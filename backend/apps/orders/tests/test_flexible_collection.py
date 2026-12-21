from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

from django.core import mail
from django.db import close_old_connections, transaction
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.security.errors import AuthError
from apps.accounts.security.state import get_redis_client
from apps.accounts.security.tokens import token_hash
from apps.accounts.tests.helpers import SessionFixtures
from apps.orders.models import CollectionReminder, Order, StockReservation
from apps.orders.services.collection_reminders import send_reminder
from apps.orders.services.collection_services import confirm_locked, lock_machines, quote_locked, release_due_collection_stock
from apps.orders.services.order_services import expire_orders, mark_paid
from apps.orders.services.pickup_services import issue_pass, pickup
from apps.orders.services.receipt_services import deliver_receipt
from apps.orders.services.reservation_requests import decide, hub_details, owner_details, submit
from apps.orders.tests import test_orders as fixtures
from apps.payments.models import PaymentTransaction
from apps.payments.services.payment_services import process_refund, request_refund
from apps.terminals.models import Terminal, TerminalSlot
from apps.terminals.services.inventory_services import set_stock


@override_settings(FLEXIBLE_COLLECTION_ENABLED=True, EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"], PAYMENTS_PUBLIC_BASE_URL="https://hub.example.test")
class FlexibleCollectionTests(SessionFixtures, TransactionTestCase):
    reserve = fixtures.OrderTests.reserve

    def setUp(self):
        fixtures.OrderTests.setUp(self)
        self.prefix = f"have:test:flex-collection:{uuid4().hex}:"
        redis_settings = override_settings(AUTH_REDIS_PREFIX=self.prefix)
        redis_settings.enable()
        self.addCleanup(redis_settings.disable)
        self.redis = get_redis_client()
        self.addCleanup(self.cleanup_redis)
        self.other = Terminal.objects.create(serial_number="ORDER-OTHER", display_name="Alternate",
            address_en="Test", address_ar="تجريبي", latitude=0, longitude=0, device_credential_hash="1" * 64)
        slot = TerminalSlot.objects.create(terminal=self.other, slot_code="A1", product=self.product, capacity=30)
        self.alternate_stock = set_stock(slot_id=slot.pk, batch=self.batch, quantity=2)
        secret = uuid4().hex
        self.terminal.device_credential_hash = token_hash(secret)
        self.terminal.save(update_fields=["device_credential_hash"])
        self.client = APIClient(enforce_csrf_checks=True)
        self.headers = {"HTTP_X_TERMINAL_SERIAL": self.terminal.pk, "HTTP_X_TERMINAL_KEY": secret}

    def quote(self, order, terminal):
        with transaction.atomic():
            locked = Order.objects.select_for_update().get(pk=order.pk)
            return quote_locked(locked, lock_machines(locked, terminal), "test-session")

    def confirm(self, order, terminal, quote):
        with transaction.atomic():
            locked = Order.objects.select_for_update().get(pk=order.pk)
            return confirm_locked(locked, lock_machines(locked, terminal), "test-session", quote["quote"])

    def test_collect_two_by_qr_and_last_pack_after_hold_using_signed_in_flow(self):
        order = mark_paid(self.reserve().pk)
        self.assertEqual(order.collection_reserved_until - order.paid_at, timedelta(days=3))
        self.assertEqual(order.collection_deadline - order.paid_at, timedelta(days=60))
        with patch("apps.orders.services.pickup_services.live_session", return_value=False):
            issued = issue_pass(self.user, order.pk)
            with self.assertRaises(AuthError) as cooldown:
                issue_pass(self.user, order.pk)
            self.assertEqual(cooldown.exception.status, 429)
            scan = pickup(self.other, issued["code"], "scan")
            self.assertEqual((scan["pack_count"], scan["collection"]["remaining_pack_count"]), (2, 1))
            with self.assertRaises(AuthError):
                pickup(self.terminal, issued["code"], "confirm")
            self.assertEqual(pickup(self.other, issued["code"], "confirm")["status"], "COMPLETED")
            self.assertEqual(pickup(self.other, issued["code"], "confirm")["status"], "COMPLETED")
        order.refresh_from_db()
        self.assertEqual(order.status, "PENDING")
        self.assertEqual(order.items.get().quantity_dispensed, 2)
        self.assertEqual(StockReservation.objects.get(order_product__order=order).quantity, 1)
        self.stock.refresh_from_db()
        self.alternate_stock.refresh_from_db()
        self.assertEqual((self.stock.quantity_on_hand, self.alternate_stock.quantity_on_hand), (12, 0))
        with patch("django.utils.timezone.now", return_value=order.collection_reserved_until):
            release_due_collection_stock(timezone.now())
            self.assertEqual(StockReservation.objects.get(order_product__order=order).status, "RELEASED")
            self.assertEqual(self.quote(order, self.other)["pack_count"], 0)
            endpoint = f"/api/v1/terminals/orders/{order.pk}/collect/"
            guest = self.start_guest()
            guest_headers = self.headers | {"HTTP_AUTHORIZATION": f"Bearer {guest}"}
            self.assertEqual(self.client.get(endpoint, **guest_headers).status_code, 401)
            login = self.terminal_login(guest)
            self.assertEqual(login.status_code, 200, login.data)
            headers = self.headers | {"HTTP_AUTHORIZATION": "Bearer " + login.data["session_token"]}
            final = self.client.get(endpoint, **headers)
            self.assertEqual(final.status_code, 200, final.data)
            self.assertEqual(final.data["pack_count"], 1)
            for _ in range(2):
                confirmation = self.client.post(endpoint, {"quote": final.data["quote"]}, format="json", **headers)
                self.assertEqual(confirmation.status_code, 200, confirmation.data)
                self.assertEqual(confirmation.data["status"], "COMPLETED")
        self.assertEqual(order.collections.count(), 2)
        self.assertEqual(order.items.get().quantity_dispensed, 3)

    def test_refund_at_deadline_uses_original_unit_price_for_one_remaining_pack(self):
        order = mark_paid(self.reserve().pk)
        PaymentTransaction.objects.create(order=order, operation="CAPTURE", amount=order.total_paid,
            status="SUCCEEDED", provider_reference="sandbox-capture", idempotency_key="flex-capture")
        self.confirm(order, self.other, self.quote(order, self.other))
        self.product.price = Decimal("50.00")
        self.product.save(update_fields=["price"])
        self.assertFalse(expire_orders(now=order.collection_deadline - timedelta(seconds=1)))
        with patch("django.utils.timezone.now", return_value=order.collection_deadline):
            self.assertEqual(len(expire_orders()), 1)
            refund = request_refund(order)
            self.assertEqual(request_refund(order).pk, refund.pk)
            self.assertEqual(refund.amount, Decimal("18.50"))
            with patch("apps.payments.services.kashier_services.refund", return_value={"status": "SUCCESS"}) as provider:
                process_refund(refund.pk)
                process_refund(refund.pk)
                provider.assert_called_once_with("sandbox-capture", Decimal("18.50"))
        order.refresh_from_db()
        self.assertEqual(order.total_refunded, Decimal("18.50"))
        self.assertEqual(order.items.get().quantity_refunded, 1)

    def test_two_kiosks_confirming_at_once_cannot_exceed_outstanding_packs(self):
        order = mark_paid(self.reserve().pk)
        first = self.quote(order, self.terminal)
        second = self.quote(order, self.other)
        start = Barrier(2)

        def confirm(terminal, quote):
            close_old_connections()
            try:
                start.wait(timeout=5)
                return self.confirm(order, terminal, quote).status
            except AuthError:
                return "STALE"
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(confirm, self.terminal, first), pool.submit(confirm, self.other, second)]
            results = [future.result(timeout=15) for future in futures]
        self.assertEqual(results.count("STALE"), 1)
        self.assertEqual(order.collections.count(), 1)
        self.assertIn(order.items.get().quantity_dispensed, (2, 3))

    def test_stock_change_requires_new_confirmation(self):
        order = mark_paid(self.reserve().pk)
        details = self.quote(order, self.other)
        set_stock(slot_id=self.alternate_stock.terminal_slot_id, batch=self.batch, quantity=1)
        with self.assertRaises(AuthError):
            self.confirm(order, self.other, details)
        self.assertFalse(order.collections.exists())
        self.assertEqual(order.items.get().quantity_dispensed, 0)

    def test_checkout_and_rereservation_cannot_claim_the_same_last_pack(self):
        order = mark_paid(self.reserve().pk)
        after_release = order.collection_reserved_until + timedelta(minutes=1)
        with patch("django.utils.timezone.now", return_value=after_release):
            release_due_collection_stock(after_release)
            set_stock(slot_id=self.stock.terminal_slot_id, batch=self.batch, quantity=1)
            submit(order_id=order.pk, customer_id=self.user.pk, submission_id=uuid4(),
                   offer=hub_details(order)["offer"], reason="")
            request = order.reservation_requests.get()
            offer = owner_details(request, after_release)["offer"]
            barrier = Barrier(2)

            def run(work):
                close_old_connections()
                try:
                    barrier.wait(timeout=5)
                    return work()
                except AuthError:
                    return "UNAVAILABLE"
                finally:
                    close_old_connections()

            with ThreadPoolExecutor(max_workers=2) as executor:
                buyer = executor.submit(run, lambda: self.reserve(items={str(self.product.pk): 1}).status)
                reviewer = executor.submit(run, lambda: decide(request.pk, None, "accept", offer)[0].status)
                buy_status, review_status = buyer.result(timeout=10), reviewer.result(timeout=10)
            self.assertIn((buy_status, review_status), [("PENDING", "UNAVAILABLE"), ("UNAVAILABLE", "APPROVED")])
            self.assertEqual(sum(StockReservation.objects.filter(stock=self.stock, status="ACTIVE")
                                 .values_list("quantity", flat=True)), 1)

    def test_interrupted_simulated_pickup_rolls_back_and_can_retry_the_same_quote(self):
        order = mark_paid(self.reserve().pk)
        details = self.quote(order, self.other)
        with patch("apps.orders.models.OrderProduct.save", side_effect=RuntimeError("Interrupted")):
            with self.assertRaises(RuntimeError):
                self.confirm(order, self.other, details)
        self.alternate_stock.refresh_from_db()
        self.assertEqual(self.alternate_stock.quantity_on_hand, 2)
        self.assertFalse(order.collections.exists())
        self.confirm(order, self.other, details)
        self.confirm(order, self.other, details)
        self.assertEqual(order.collections.count(), 1)

    def test_reminders_use_four_windows_and_skip_stale_or_completed_orders(self):
        order = mark_paid(self.reserve(language="ar").pk)
        reminders = list(CollectionReminder.objects.filter(order=order).order_by("due_at"))
        self.assertEqual([row.due_at - order.paid_at for row in reminders],
            [timedelta(days=days) for days in (1, 2, 3, 58)])
        with patch("django.utils.timezone.now", return_value=order.paid_at + timedelta(days=3)):
            self.assertFalse(send_reminder(reminders[0].pk))
            self.assertTrue(send_reminder(reminders[2].pk))
            self.assertFalse(send_reminder(reminders[2].pk))
            self.assertEqual(StockReservation.objects.get(order_product__order=order).status, "RELEASED")
            self.assertEqual(len(mail.outbox), 1)
            self.assertIn("عرض الطلب", mail.outbox[0].body)
            self.assertIn(f"/orders/{order.pk}", mail.outbox[0].body)
            self.assertTrue(mail.outbox[0].alternatives)
            self.confirm(order, self.terminal, self.quote(order, self.terminal))
        with patch("django.utils.timezone.now", return_value=reminders[3].due_at):
            self.assertFalse(send_reminder(reminders[3].pk))

    @override_settings(GUEST_PRINT_ONLY_CHECKOUT=True)
    def test_guest_print_only_receipt_is_auditable_without_an_email_job(self):
        from apps.orders.services.order_services import fulfil_order
        order = mark_paid(self.reserve(channel="TERMINAL", customer=None, email="", print_requested=True).pk)
        fulfil_order(order.pk)
        order.refresh_from_db()
        self.assertIsNone(order.collection_reserved_until)
        self.assertTrue(order.receipt.receipt_number)
        self.assertFalse(deliver_receipt(order.receipt.pk))
        self.assertEqual(order.receipt.email_attempts, 0)
