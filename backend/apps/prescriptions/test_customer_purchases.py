from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from apps.accounts.services.doctor_services.registration import create_doctor_account
from apps.accounts.security.errors import AuthError
from apps.orders.tests import test_orders as order_fixtures
from apps.orders.models import Order, PickupPass
from apps.orders.services.order_services import reserve_order, mark_paid, fulfil_order, cancel_order
from apps.orders.services.pickup_services import issue_pass, pickup
from apps.terminals.models import Terminal
from apps.terminals.services.session_services import operate
from .models import Prescription, PrescriptionLine, PrescribingEligibility
from .customer_services import claim, line_balance, cancel_invalid_paid_orders


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class CustomerPurchaseTests(TestCase):
    def setUp(self):
        order_fixtures.OrderTests.setUp(self)
        self.user.phone_verified_at = timezone.now()
        self.user.save()
        doctor_user = create_doctor_account(first_name="Example", last_name="Doctor",
            phone_number="01112345678", email="rx-doctor@example.test", password="Example-password-4826!",
            professional_license_number="TEST", specialty="General", clinic_name="Example", clinic_address="Example")
        self.product.requires_prescription = True
        self.product.save()
        PrescribingEligibility.objects.create(product=self.product, approved=True, review_reason="Isolated fixture")
        self.rx = Prescription.objects.create(reference="HAVE-RX-" + uuid4().hex[:20], doctor=doctor_user.doctor,
            patient_phone_number=self.user.phone_number, expires_at=timezone.now()+timedelta(days=30),
            snapshot={"doctor":{"name":"Example Doctor"},"clinic":{"name":"Example Clinic"},
                      "lines":[{"product_id":self.product.pk,"name_en":self.product.name_en,"quantity":3,
                                "refills":1,"instructions":"Fictional instructions"}]})
        self.line = PrescriptionLine.objects.create(prescription=self.rx, product=self.product, quantity=3,
                                                    refills=1, instructions="Fictional instructions")

    def reserve(self, quantity=2, **changes):
        values = dict(terminal=self.terminal, customer=self.user.customer, items={str(self.product.pk):quantity},
            cart_version="prescription-selection", email=self.user.email, channel="HUB",
            idempotency_key=str(uuid4()), prescription_selection=[{"line_id":self.line.pk,"quantity":quantity}])
        return reserve_order(**(values | changes))

    def test_fleet_coverage_matches_detail_and_has_bounded_queries(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        from .customer_services import collection_coverage, customer_data
        self.rx = claim(self.user, self.rx.pk)
        with CaptureQueriesContext(connection) as before:
            rows = collection_coverage(self.rx)
        for row in rows:
            detail = customer_data(self.rx, Terminal.objects.get(pk=row['serial_number']))
            needed = [line for line in detail['lines'] if line['available_packs'] > 0]
            expected = 'all' if needed and all(line['purchase_limit'] >= line['available_packs'] for line in needed) else 'some' if any(line['purchase_limit'] for line in needed) else 'none'
            self.assertEqual(row['coverage'], expected)
        for index in range(8):
            Terminal.objects.create(serial_number=f'COVERAGE-{index}', display_name='Fictional',
                latitude=30, longitude=31)
        with CaptureQueriesContext(connection) as after:
            collection_coverage(self.rx)
        self.assertEqual(len(before), len(after))
        self.reserve(2)
        rows = collection_coverage(self.rx)
        detail = customer_data(self.rx, self.terminal)
        self.assertEqual(detail['lines'][0]['available_packs'], 1)
        self.assertEqual(next(row['coverage'] for row in rows if row['serial_number'] == self.terminal.pk), 'all')
        self.terminal.maintenance_enabled = True
        self.terminal.save()
        self.assertEqual(next(row['coverage'] for row in collection_coverage(self.rx) if row['serial_number'] == self.terminal.pk), 'none')

    def test_coverage_endpoint_requires_ownership(self):
        api = APIClient()
        url = f"/api/v1/hub/prescriptions/{self.rx.pk}/coverage/"
        self.assertEqual(api.get(url).status_code, 401)
        with patch("apps.accounts.security.authentication.HubAuthentication.authenticate", return_value=(self.user, None)):
            self.assertEqual(api.get(url).status_code, 404)
            claim(self.user, self.rx.pk)
            response = api.get(url)
            self.assertEqual(response.status_code, 200)
            self.assertIn('coverage', response.data[0])
            self.assertNotIn('lines', response.data[0])
            self.rx.customer = None
            self.rx.disputed = True
            self.rx.save()
            self.assertEqual(api.get(url).status_code, 404)

    def test_hub_prescription_history_filters_before_paging_and_omits_details(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        api = APIClient()
        url = "/api/v1/hub/prescriptions/history/"
        self.assertEqual(api.get(url).status_code, 401)
        self.rx.snapshot["doctor"].update(first_name="Example", last_name="Doctor")
        self.rx.snapshot["clinic"]["address"] = "Example clinic address"
        self.rx.save(update_fields=["snapshot"])
        with patch("apps.accounts.security.authentication.HubAuthentication.authenticate", return_value=(self.user, None)):
            unclaimed = api.get(url, {"view": "unclaimed"})
            self.assertEqual(unclaimed.data["unclaimed"][0]["id"], str(self.rx.pk))
            self.assertNotIn("doctor", unclaimed.data["unclaimed"][0])
            claim(self.user, self.rx.pk)
            with CaptureQueriesContext(connection) as short:
                before = api.get(url, {"view": "current"})
            self.assertEqual(before.status_code, 200)
            Prescription.objects.bulk_create([
                Prescription(reference="HAVE-RX-" + uuid4().hex[:20], doctor=self.rx.doctor,
                    customer=self.user.customer, patient_phone_number=self.user.phone_number,
                    expires_at=timezone.now() - timedelta(days=1), snapshot=self.rx.snapshot)
                for _ in range(101)
            ])
            with CaptureQueriesContext(connection) as long:
                current = api.get(url, {"view": "current"})
            self.assertEqual(len(short), len(long))
            self.assertEqual(current.data, before.data)
            self.assertEqual(current.data["prescriptions"][0]["id"], str(self.rx.pk))
            previous = api.get(url, {"view": "previous"})
            self.assertEqual(previous.data["next"], 2)
            self.assertEqual(len(previous.data["prescriptions"]), 20)
            self.assertNotIn("patient", previous.data["prescriptions"][0])
            self.assertNotIn("lines", previous.data["prescriptions"][0])

    def test_collection_locations_expose_stored_coordinates(self):
        from decimal import Decimal
        from apps.terminals.services.discovery_services import collection_terminals
        rows = collection_terminals(self.user.pk)
        row = next(item for item in rows if item['serial_number'] == self.terminal.pk)
        self.assertEqual(Decimal(row['latitude']), self.terminal.latitude)
        self.assertEqual(Decimal(row['longitude']), self.terminal.longitude)

    def test_claim_requires_exact_verified_phone_and_is_explicit_idempotent(self):
        with self.assertRaises(AuthError):
            self.reserve()
        self.user.phone_verified_at = None
        with self.assertRaises(AuthError):
            claim(self.user, self.rx.pk)
        self.user.phone_verified_at = timezone.now()
        self.user.phone_number = "+201112345678"
        with self.assertRaises(AuthError):
            claim(self.user, self.rx.pk)
        self.user.refresh_from_db()
        self.assertEqual(claim(self.user, self.rx.pk).customer_id, self.user.pk)
        self.assertEqual(claim(self.user, self.rx.pk).customer_id, self.user.pk)

    def test_expired_late_claim_remains_readable_but_not_purchasable(self):
        self.rx.expires_at = timezone.now()-timedelta(days=1)
        self.rx.save()
        claim(self.user, self.rx.pk)
        from .customer_services import customer_data
        self.assertEqual(customer_data(claim(self.user, self.rx.pk))["status"], "EXPIRED")
        with self.assertRaises(AuthError):
            self.reserve()

    def test_allowance_holds_release_partial_dispense_and_refill_boundary(self):
        claim(self.user, self.rx.pk)
        order = self.reserve()
        self.assertEqual(line_balance(self.line)["available_packs"], 1)
        with self.assertRaises(AuthError):
            self.reserve()
        cancel_order(order.pk)
        self.assertEqual(line_balance(self.line)["available_packs"], 3)
        paid = self.reserve()
        mark_paid(paid.pk)
        fulfil_order(paid.pk)
        self.assertEqual(line_balance(self.line)["dispensed_packs"], 2)
        with self.assertRaises(AuthError):
            self.reserve()
        final = self.reserve(quantity=1)
        mark_paid(final.pk)
        fulfil_order(final.pk)
        self.assertEqual(line_balance(self.line)["available_packs"], 3)
        refill = self.reserve(quantity=3)
        mark_paid(refill.pk)
        fulfil_order(refill.pk)
        self.assertEqual(line_balance(self.line)["available_packs"], 0)
        with self.assertRaises(AuthError):
            self.reserve(quantity=1)

    def test_paid_supply_stays_active_until_collected_then_fulfils(self):
        from .customer_services import customer_data
        self.line.refills = 0
        self.line.save()
        self.rx = claim(self.user, self.rx.pk)
        order = self.reserve(quantity=3)
        mark_paid(order.pk)
        data = customer_data(self.rx)
        self.assertEqual(data['status'], 'ACTIVE')
        self.assertEqual(data['lines'][0]['available_packs'], 0)
        self.assertEqual(data['lines'][0]['held_packs'], 3)
        self.assertIsNotNone(data['order_summaries'][0]['paid_at'])
        self.assertEqual(data['order_summaries'][0]['kiosk_name'], self.terminal.display_name)
        fulfil_order(order.pk)
        data = customer_data(self.rx)
        self.assertEqual(data['status'], 'FULFILLED')
        self.assertEqual(data['lines'][0]['held_packs'], 0)
        self.assertEqual(data['order_summaries'][0]['status'], 'COMPLETED')

    def test_identical_retry_and_changed_selection_conflict(self):
        claim(self.user, self.rx.pk)
        key = str(uuid4())
        order = self.reserve(idempotency_key=key)
        self.assertEqual(self.reserve(idempotency_key=key).pk, order.pk)
        with self.assertRaises(AuthError):
            self.reserve(quantity=1, idempotency_key=key)

    def test_revocation_blocks_paid_collection_and_releases_allowance(self):
        claim(self.user, self.rx.pk)
        order = self.reserve()
        mark_paid(order.pk)
        self.rx.revoked_at = timezone.now()
        self.rx.save()
        with self.assertRaises(AuthError):
            fulfil_order(order.pk)
        order.refresh_from_db()
        self.assertEqual(order.status,"CANCELLED")
        self.assertEqual(order.cancellation_reason,"PRESCRIPTION_INVALID")
        self.assertEqual(line_balance(self.line)["held_packs"],0)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity_on_hand,12)

    def test_worker_cancels_paid_expired_rx_without_waiting_for_collection(self):
        claim(self.user, self.rx.pk)
        order = self.reserve()
        mark_paid(order.pk)
        self.rx.expires_at = timezone.now()-timedelta(seconds=1)
        self.rx.save()
        cancel_invalid_paid_orders()
        order.refresh_from_db()
        self.assertEqual(order.status,"CANCELLED")

    def paid(self):
        claim(self.user, self.rx.pk)
        order = self.reserve()
        mark_paid(order.pk)
        return order

    @override_settings(FLEXIBLE_COLLECTION_ENABLED=True)
    def test_partial_flexible_pickup_keeps_outstanding_allowance_until_prescription_expiry(self):
        from apps.orders.services.collection_services import confirm_locked, lock_machines, quote_locked, release_due_collection_stock
        from apps.terminals.models import TerminalSlot
        from apps.terminals.services.inventory_services import set_stock
        from django.db import transaction

        self.rx.expires_at = timezone.now() + timedelta(days=5)
        self.rx.save(update_fields=["expires_at"])
        order = self.paid()
        order.refresh_from_db()
        self.assertEqual(order.collection_deadline, self.rx.expires_at)
        other = Terminal.objects.create(serial_number="RX-OTHER", display_name="Alternate",
            address_en="Test", address_ar="تجريبي", latitude=0, longitude=0, device_credential_hash="1" * 64)
        slot = TerminalSlot.objects.create(terminal=other, slot_code="A1", product=self.product, capacity=5)
        set_stock(slot_id=slot.pk, batch=self.batch, quantity=1)
        with transaction.atomic():
            locked = Order.objects.select_for_update().get(pk=order.pk)
            machine = lock_machines(locked, other)
            quote = quote_locked(locked, machine, "test")
            confirm_locked(locked, machine, "test", quote["quote"])
        release_due_collection_stock(order.collection_reserved_until)
        self.assertEqual(line_balance(self.line)["dispensed_packs"], 1)
        self.assertEqual(line_balance(self.line)["held_packs"], 1)
        self.assertEqual(line_balance(self.line)["available_packs"], 1)
        with patch("django.utils.timezone.now", return_value=self.rx.expires_at):
            cancel_invalid_paid_orders()
        order.refresh_from_db()
        self.assertEqual(order.status, "CANCELLED")
        self.assertEqual(line_balance(self.line)["held_packs"], 0)

    @patch("apps.orders.services.pickup_services.live_session", return_value=False)
    def test_pickup_is_order_scoped_one_use_and_confirmation_required(self, _live):
        order = self.paid()
        code = issue_pass(self.user,order.pk)["code"]
        scanned = pickup(self.terminal,code,"scan")
        self.assertIsNone(scanned["phone_number"])
        self.assertEqual(scanned["pack_count"],2)
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity_on_hand,12)
        with self.assertRaises(AuthError):
            operate(self.terminal,"start")
        self.assertEqual(pickup(self.terminal,code,"confirm")["status"],"COMPLETED")
        self.assertEqual(pickup(self.terminal,code,"confirm")["status"],"COMPLETED")
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity_on_hand,10)

    @patch("apps.orders.services.pickup_services.live_session", return_value=False)
    def test_not_now_keeps_paid_order_and_invalidates_pass(self, _live):
        order = self.paid()
        code = issue_pass(self.user,order.pk)["code"]
        pickup(self.terminal,code,"scan")
        self.assertEqual(pickup(self.terminal,code,"dismiss")["phone_number"],self.user.phone_number)
        order.refresh_from_db()
        self.assertEqual(order.status,"PENDING")
        with self.assertRaises(AuthError):
            pickup(self.terminal,code,"confirm")
        PickupPass.objects.filter(order=order).update(created_at=timezone.now() - timedelta(seconds=10))
        self.assertNotEqual(issue_pass(self.user,order.pk)["code"],code)

    @patch("apps.orders.services.pickup_services.live_session", return_value=False)
    def test_pass_expiry_replacement_wrong_machine_and_cancellation(self, _live):
        order = self.paid()
        old = issue_pass(self.user,order.pk)["code"]
        PickupPass.objects.filter(order=order).update(created_at=timezone.now() - timedelta(seconds=10))
        code = issue_pass(self.user,order.pk)["code"]
        with self.assertRaises(AuthError):
            pickup(self.terminal,old,"scan")
        other = Terminal.objects.create(serial_number="OTHER",display_name="Other",address_en="Other",address_ar="Other",
            latitude=0,longitude=0,device_credential_hash="1"*64)
        with self.assertRaises(AuthError):
            pickup(other,code,"scan")
        PickupPass.objects.filter(order=order,status="ISSUED").update(expires_at=timezone.now()-timedelta(seconds=1))
        with self.assertRaises(AuthError):
            pickup(self.terminal,code,"scan")
        PickupPass.objects.filter(order=order).update(created_at=timezone.now() - timedelta(seconds=10))
        code = issue_pass(self.user,order.pk)["code"]
        pickup(self.terminal,code,"scan")
        cancel_order(order.pk)
        with self.assertRaises(AuthError):
            pickup(self.terminal,code,"confirm")

    def test_unknown_or_live_session_blocks_scan_without_consuming_pass(self):
        order = self.paid()
        code = issue_pass(self.user,order.pk)["code"]
        for value in (True,None):
            with patch("apps.orders.services.pickup_services.live_session",return_value=value),self.assertRaises(AuthError):
                pickup(self.terminal,code,"scan")
        self.assertEqual(PickupPass.objects.get(order=order).status,"ISSUED")

    def test_customer_api_never_discloses_unclaimed_clinical_contents(self):
        api = APIClient()
        self.assertEqual(api.get("/api/v1/hub/prescriptions/").status_code,401)
        with patch("apps.accounts.security.authentication.HubAuthentication.authenticate",return_value=(self.user,None)):
            response = api.get("/api/v1/hub/prescriptions/")
            self.assertEqual(response.status_code,200,response.data)
            self.assertEqual(len(response.data["unclaimed"]),1)
            self.assertNotIn("lines",response.data["unclaimed"][0])
            self.assertEqual(api.get(f"/api/v1/hub/prescriptions/{self.rx.pk}/").status_code,404)

    @patch("apps.orders.services.pickup_services.live_session", return_value=False)
    def test_owner_block_releases_pickup_scope_without_cancelling_paid_order(self, _live):
        from apps.accounts.services.owner_services.registration import create_owner_account
        from apps.operations.services.actions import account_action
        owner = create_owner_account(first_name="Owner", last_name="Example", phone_number="01212345678",
            email="owner-pickup@example.test", password="Example-Owner-Password-4826!")
        order = self.paid()
        code = issue_pass(self.user, order.pk)["code"]
        pickup(self.terminal, code, "scan")
        account_action(actor=owner, account_id=self.user.pk, action="block", reason="Fictional verification", action_id=uuid4())
        self.assertEqual(PickupPass.objects.get(order=order).status, "DISMISSED")
        order.refresh_from_db()
        self.assertEqual(order.status, "PENDING")
        account_action(actor=owner, account_id=self.user.pk, action="unblock", reason="Fictional verification", action_id=uuid4())
        with self.assertRaises(AuthError):
            pickup(self.terminal, code, "confirm")

    def test_stock_reasons_and_disputed_claim_privacy(self):
        from .customer_services import customer_data
        claim(self.user, self.rx.pk)
        self.rx.refresh_from_db()
        self.assertIsNone(customer_data(self.rx, self.terminal)["lines"][0]["unavailable_reason"])
        self.batch.expiry_date = timezone.localdate()-timedelta(days=1)
        self.batch.save()
        self.assertEqual(customer_data(self.rx, self.terminal)["lines"][0]["unavailable_reason"], "EXPIRED_STOCK")
        self.rx.disputed = True
        self.rx.save()
        api = APIClient()
        with patch("apps.accounts.security.authentication.HubAuthentication.authenticate",return_value=(self.user,None)):
            self.assertEqual(api.get(f"/api/v1/hub/prescriptions/{self.rx.pk}/").status_code, 404)
            self.assertEqual(api.get("/api/v1/hub/prescriptions/").data["prescriptions"], [])

    @patch("apps.orders.services.pickup_services.live_session", return_value=False)
    def test_rotated_device_cannot_use_an_authenticated_stale_device_snapshot(self, _live):
        order = self.paid()
        stale_device = Terminal.objects.get(pk=self.terminal.pk)
        Terminal.objects.filter(pk=self.terminal.pk).update(device_credential_hash="2" * 64)
        code = issue_pass(self.user, order.pk)["code"]
        with self.assertRaises(AuthError):
            pickup(stale_device, code, "scan")


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class PrescriptionConcurrencyTests(TransactionTestCase):
    def setUp(self):
        CustomerPurchaseTests.setUp(self)
        claim(self.user, self.rx.pk)

    def parallel(self, operation):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        from django.db import close_old_connections, connections
        barrier = Barrier(2)
        def run(index):
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                return operation(index)
            except AuthError:
                return None
            finally:
                connections.close_all()
        with ThreadPoolExecutor(max_workers=2) as pool:
            return list(pool.map(run, range(2)))

    def reserve(self, terminal=None):
        return reserve_order(terminal=terminal or self.terminal, customer=self.user.customer,
            items={str(self.product.pk):2}, cart_version="prescription-selection", email=self.user.email,
            channel="HUB", idempotency_key=str(uuid4()),
            prescription_selection=[{"line_id":self.line.pk,"quantity":2}])

    def test_two_machines_cannot_hold_the_same_prescribed_packs(self):
        from apps.terminals.models import TerminalSlot
        from apps.terminals.services.inventory_services import set_stock
        other = Terminal.objects.create(serial_number="OTHER",display_name="Other",address_en="Other",address_ar="Other",
            latitude=0,longitude=0,device_credential_hash="1"*64)
        slot = TerminalSlot.objects.create(terminal=other,slot_code="A1",product=self.product,capacity=30)
        set_stock(slot_id=slot.pk,batch=self.batch,quantity=12)
        result = self.parallel(lambda index:self.reserve(other if index else self.terminal).pk)
        self.assertEqual(sum(value is not None for value in result),1)
        self.assertEqual(line_balance(self.line)["held_packs"],2)

    @patch("apps.orders.services.pickup_services.live_session",return_value=False)
    def test_two_confirms_only_dispense_once(self,_live):
        order=self.reserve()
        mark_paid(order.pk)
        code=issue_pass(self.user,order.pk)["code"]
        pickup(self.terminal,code,"scan")
        result=self.parallel(lambda _:pickup(self.terminal,code,"confirm")["status"])
        self.assertEqual(result,["COMPLETED","COMPLETED"])
        self.stock.refresh_from_db()
        self.assertEqual(self.stock.quantity_on_hand,10)
        self.assertEqual(line_balance(self.line)["dispensed_packs"],2)

    def test_revocation_racing_with_collection_preserves_one_verified_outcome(self):
        from django.db import transaction
        order=self.reserve()
        mark_paid(order.pk)
        def operation(index):
            if not index:
                return fulfil_order(order.pk).status
            with transaction.atomic():
                row=Prescription.objects.select_for_update().get(pk=self.rx.pk)
                row.revoked_at=timezone.now()
                row.save(update_fields=["revoked_at"])
            return "REVOKED"
        self.parallel(operation)
        self.stock.refresh_from_db()
        order.refresh_from_db()
        self.assertIn(order.status,["CANCELLED","COMPLETED"])
        self.assertEqual(self.stock.quantity_on_hand,10 if order.status=="COMPLETED" else 12)
