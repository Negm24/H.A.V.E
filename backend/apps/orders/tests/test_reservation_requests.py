from datetime import timedelta
from uuid import uuid4
from unittest.mock import patch

from django.core import mail
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.security.errors import AuthError
from apps.accounts.services.owner_services.registration import create_owner_account
from apps.catalogue.models import ProductBatch
from apps.catalogue.services.catalogue_services import availability
from apps.orders.models import CollectionReminder, StockReservation
from apps.orders.services.collection_reminders import send_approval, send_reminder
from apps.orders.services.collection_services import confirm_locked, quote_locked, release_due_collection_stock
from apps.orders.services.order_services import mark_paid
from apps.orders.services.reservation_requests import actionable_requests, decide, hub_details, owner_details, reconcile_request, submit
from apps.orders.tests import test_orders as fixtures
from apps.terminals.services.inventory_services import set_stock


@override_settings(FLEXIBLE_COLLECTION_ENABLED=True, EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
                   PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class ReservationRequestTests(TestCase):
    setUp = fixtures.OrderTests.setUp
    reserve = fixtures.OrderTests.reserve

    def request(self, order, submission_id=None):
        offer = hub_details(order)["offer"]
        submit(order_id=order.pk, customer_id=self.user.pk, submission_id=submission_id or uuid4(), offer=offer,
               reason="I will be out of town.")
        return order.reservation_requests.latest("pk")

    def test_active_reset_keeps_stock_reserved_and_reschedules_only_release(self):
        order = mark_paid(self.reserve(language="ar").pk)
        start = order.paid_at + timedelta(hours=12)
        old_end, deadline = order.collection_reserved_until, order.collection_deadline
        release = CollectionReminder.objects.get(order=order, kind="released")
        final = CollectionReminder.objects.get(order=order, kind="final")
        with patch("django.utils.timezone.now", return_value=start):
            submission_id = uuid4()
            row = self.request(order, submission_id)
            self.assertEqual(self.request(order, submission_id).pk, row.pk)
            self.assertEqual(order.reservation_requests.count(), 1)
            self.assertEqual(list(actionable_requests(start)), [(row, "EXTEND")])
            self.assertEqual(availability(self.terminal)[self.product.pk], 9)
            offer = owner_details(row, start)["offer"]
            approved, changed = decide(row.pk, None, "accept", offer)
            self.assertFalse(changed)
            self.assertEqual(approved.status, "APPROVED")
            self.assertEqual(decide(row.pk, None, "accept", offer)[0].approved_until, approved.approved_until)
            self.assertTrue(send_approval(row.pk))
            self.assertFalse(send_approval(row.pk))
            self.assertEqual(len(mail.outbox), 1)
            self.assertIn("تمت الموافقة", mail.outbox[0].subject)
        order.refresh_from_db()
        self.assertEqual(order.collection_reserved_until, start + timedelta(days=3))
        self.assertEqual(order.collection_deadline, deadline)
        self.assertEqual(CollectionReminder.objects.get(pk=final.pk).due_at, final.due_at)
        self.assertEqual(CollectionReminder.objects.get(pk=release.pk).due_at, order.collection_reserved_until)
        with patch("django.utils.timezone.now", return_value=old_end):
            release_due_collection_stock(old_end)
            self.assertFalse(send_reminder(release.pk))
            self.assertEqual(availability(self.terminal)[self.product.pk], 9)
            repeat = self.request(order)
            refused, _ = decide(repeat.pk, None, "refuse", owner_details(repeat, old_end)["offer"])
            self.assertEqual(refused.status, "REFUSED")
            self.assertFalse(send_approval(repeat.pk))
            with self.assertRaises(AuthError):
                self.request(order)

    def test_expired_hold_reserves_only_available_packs_and_can_use_a_restocked_batch(self):
        order = mark_paid(self.reserve().pk)
        after_release = order.collection_reserved_until + timedelta(hours=1)
        with patch("django.utils.timezone.now", return_value=after_release):
            release_due_collection_stock(after_release)
            set_stock(slot_id=self.slot.pk, batch=self.batch, quantity=0)
            batch = ProductBatch.objects.create(product=self.product, batch_number="RESTOCK",
                expiry_date=timezone.localdate() + timedelta(days=35))
            new_stock = set_stock(slot_id=self.slot.pk, batch=batch, quantity=2)
            row = self.request(order)
            offer = owner_details(row, after_release)["offer"]
            set_stock(slot_id=self.slot.pk, batch=batch, quantity=1)
            _, changed = decide(row.pk, None, "accept", offer)
            self.assertTrue(changed)
            current = owner_details(row, after_release)
            self.assertEqual(current["items"][0]["quantity"], 1)
            approved, changed = decide(row.pk, None, "accept", current["offer"])
            self.assertFalse(changed)
            self.assertEqual(list(approved.approved_quantities.values()), [1])
            order.refresh_from_db()
            self.assertEqual(StockReservation.objects.get(order_product__order=order, status="ACTIVE").stock_id, new_stock.pk)
            self.assertEqual(order.items.get().terminal_stock_id, self.stock.pk)
            self.assertEqual(availability(self.terminal)[self.product.pk], 0)
            quote = quote_locked(order, self.terminal, "fixture")
            self.assertEqual((quote["pack_count"], quote["remaining_pack_count"]), (1, 2))
            self.assertEqual(quote["remaining_reserved_pack_count"], 0)
            confirm_locked(order, self.terminal, "fixture", quote["quote"])
            self.assertEqual(order.collections.get().allocations.get().stock_id, new_stock.pk)
            self.assertEqual(order.items.get().quantity_dispensed, 1)
            self.assertEqual(order.status, "PENDING")

    def test_no_stock_closes_pending_request_and_no_new_request_or_email(self):
        order = mark_paid(self.reserve().pk)
        now = order.collection_reserved_until + timedelta(minutes=1)
        with patch("django.utils.timezone.now", return_value=now):
            release_due_collection_stock(now)
            row = self.request(order)
            set_stock(slot_id=self.slot.pk, batch=self.batch, quantity=0)
        with patch("django.utils.timezone.now", return_value=now + timedelta(minutes=1)):
            self.assertEqual(list(actionable_requests(timezone.now())), [])
            reconcile_request(row.pk)
            row.refresh_from_db()
            self.assertEqual(row.status, "UNAVAILABLE")
            self.assertIsNone(hub_details(order)["offer"])
            with self.assertRaises(AuthError):
                self.request(order)
            self.assertFalse(send_approval(row.pk))

    def test_approval_near_deadline_caps_hold_and_pending_decision_cannot_cross_deadline(self):
        self.batch.expiry_date = timezone.localdate() + timedelta(days=90)
        self.batch.save(update_fields=["expiry_date"])
        order = mark_paid(self.reserve().pk)
        near_deadline = order.collection_deadline - timedelta(hours=2)
        with patch("django.utils.timezone.now", return_value=near_deadline):
            release_due_collection_stock(near_deadline)
            row = self.request(order)
            result, changed = decide(row.pk, None, "accept", owner_details(row, near_deadline)["offer"])
            self.assertFalse(changed)
            self.assertEqual(result.approved_until, order.collection_deadline)
        other = mark_paid(self.reserve().pk)
        near_deadline = other.collection_deadline - timedelta(hours=2)
        with patch("django.utils.timezone.now", return_value=near_deadline):
            release_due_collection_stock(near_deadline)
            row = self.request(other)
            offer = owner_details(row, near_deadline)["offer"]
        with patch("django.utils.timezone.now", return_value=other.collection_deadline):
            result, changed = decide(row.pk, None, "accept", offer)
            self.assertFalse(changed)
            self.assertEqual(result.status, "CLOSED")
            self.assertIsNone(result.approved_until)

    def test_owner_and_hub_boundaries(self):
        order = mark_paid(self.reserve().pk)
        hub = f"/api/v1/hub/orders/{order.pk}/reservation-request/"
        client = APIClient()
        self.assertEqual(client.get(hub).status_code, 401)
        client.force_authenticate(user=self.user)
        offer = client.get(hub)
        self.assertEqual(offer.status_code, 200, offer.data)
        response = client.post(hub, {"offer": offer.data["offer"], "submission_id": str(uuid4())}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        queue = client.get("/api/v1/owner/orders/reservation-requests/")
        self.assertIn(queue.status_code, (401, 403))
        owner = create_owner_account(first_name="Test", last_name="Owner", phone_number="01112345678",
                                     email="operator@example.test", password="Orchid-River-Sample-4826!")
        client.force_authenticate(user=owner)
        queue_url = "/api/v1/owner/orders/reservation-requests/"
        self.assertEqual(client.get("/api/v1/owner/overview/").data["pending_reservation_requests"], 1)
        queue = client.get(queue_url)
        self.assertEqual(queue.status_code, 200, queue.data)
        self.assertEqual(queue.data["items"][0]["customer_name"], self.user.get_full_name())
        review = queue_url + str(queue.data["items"][0]["id"]) + "/"
        result = client.post(review, {"decision": "accept", "offer": client.get(review).data["offer"]}, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data["status"], "APPROVED")
        self.assertEqual(client.get(queue_url).data["total"], 0)
        self.assertEqual(client.get("/api/v1/owner/overview/").data["pending_reservation_requests"], 0)
