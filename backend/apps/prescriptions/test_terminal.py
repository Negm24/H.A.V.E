
from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4
from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from apps.accounts.tests.helpers import SessionFixtures
from apps.accounts.services.doctor_services.registration import create_doctor_account
from apps.payments.tests.test_purchase_api import PurchaseApiTests
from apps.payments.services import kashier_services as provider
from apps.orders.models import Order
from apps.orders.services.order_services import mark_paid
from apps.carts.services.cart_services import get_cart
from .models import Prescription, PrescriptionLine, PrescribingEligibility
from .customer_services import claim, line_balance

@override_settings(KASHIER_DEFAULT_TEST_KEY="sandbox-test", KASHIER_SECRET_KEY="sandbox-test",
    KASHIER_MERCHANT_ID="MID-TEST", PAYMENTS_PUBLIC_BASE_URL="https://test.example",
    KIOSK_PUBLIC_BASE_URL="https://kiosk.example")
class TerminalPrescriptionTests(SessionFixtures, TestCase):
    terminal_call = PurchaseApiTests.terminal_call
    def setUp(self):
        PurchaseApiTests.setUp(self)
        doctor = create_doctor_account(first_name="Fictional", last_name="Doctor",
            phone_number="01112345678", email="terminal-rx@example.test", password="Example-password-4826!",
            professional_license_number="TEST", specialty="General", clinic_name="Example", clinic_address="Example")
        self.product.requires_prescription = True
        self.product.save()
        PrescribingEligibility.objects.create(product=self.product, approved=True, review_reason="Isolated fixture")
        self.rx = Prescription.objects.create(reference="HAVE-RX-"+uuid4().hex[:20], doctor=doctor.doctor,
            patient_phone_number=self.user.phone_number, expires_at=timezone.now()+timedelta(days=30),
            snapshot={"doctor":{"first_name":"Fictional","last_name":"Doctor"},
                      "clinic":{"name":"Example","address":"Example"},
                      "lines":[{"product_id":self.product.pk,"name_en":"Fictional tablets","strength":"100 mg",
                      "dosage_form":"Tablets","pack_description":"10 tablets","instructions":"Fictional only"}]})
        self.line = PrescriptionLine.objects.create(prescription=self.rx,product=self.product,quantity=3,refills=0,instructions="Fictional only")
        self.path = f"prescriptions/{self.rx.pk}/"
        self.token = self.terminal_login(self.token).data["session_token"]

    def buy(self, body=None):
        return self.terminal_call("post",f"orders/prescriptions/{self.rx.pk}/checkout/",body or self.body())

    def body(self):
        return {"lines":[{"line_id":self.line.pk,"quantity":2}],"language":"en",
                "print_requested":False,"idempotency_key":str(uuid4())}

    def test_list_claim_and_machine_detail(self):
        rows = self.terminal_call("get","prescriptions/").data
        self.assertEqual(len(rows["unclaimed"]),1)
        self.assertNotIn("lines",rows["unclaimed"][0])
        self.assertEqual(self.terminal_call("get",self.path).status_code,404)
        self.assertEqual(self.terminal_call("post",self.path+"claim/").status_code,204)
        self.assertEqual(self.terminal_call("post",self.path+"claim/").status_code,204)
        detail = self.terminal_call("get",self.path)
        self.assertEqual(detail.status_code,200,detail.data)
        self.assertEqual(detail.data["lines"][0]["purchase_limit"],3)
        rows = self.terminal_call("get","prescriptions/").data
        self.assertEqual(rows["prescriptions"][0]["status"],"ACTIVE")
        self.assertNotIn("lines",rows["prescriptions"][0])

    def test_guest_wrong_device_and_unverified_denied(self):
        guest = self.start_guest()
        self.assertEqual(self.terminal_call("get","prescriptions/",token=guest).status_code,403)
        self.assertEqual(self.client.get("/api/v1/terminals/prescriptions/").status_code,401)

    def test_history_filters_before_paging_and_keeps_unclaimed_references_separate(self):
        claim(self.user, self.rx.pk)
        def prescription(**changes):
            fields = {
                "reference": "HAVE-RX-" + uuid4().hex[:20], "doctor": self.rx.doctor,
                "patient_phone_number": self.user.phone_number, "expires_at": self.rx.expires_at,
                "snapshot": self.rx.snapshot,
            }
            return Prescription(**(fields | changes))

        unclaimed = prescription()
        unclaimed.save()
        prescription(patient_phone_number="+201111111111").save()
        path = "/api/v1/terminals/prescriptions/history/"
        headers = {**self.headers, "HTTP_AUTHORIZATION": "Bearer " + self.token}
        with CaptureQueriesContext(connection) as short:
            response = self.client.get(path, {"view": "current"}, **headers)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["prescriptions"][0]["id"], str(self.rx.pk))
        self.assertEqual(response.data["unclaimed"], [])
        self.assertIsNone(response.data["next"])
        Prescription.objects.bulk_create([
            prescription(customer_id=self.user.pk, expires_at=timezone.now() - timedelta(days=1))
            for _ in range(121)
        ])
        with CaptureQueriesContext(connection) as long:
            current = self.client.get(path, {"view": "current"}, **headers)
        self.assertEqual(current.data, response.data)
        self.assertEqual(len(long), len(short))
        previous = self.client.get(path, {"view": "previous"}, **headers)
        self.assertEqual(previous.status_code, 200, previous.data)
        self.assertEqual(previous.data["next"], 2)
        self.assertEqual(len(previous.data["prescriptions"]), 20)
        self.assertTrue(all(row["status"] == "EXPIRED" for row in previous.data["prescriptions"]))
        self.assertNotIn("lines", previous.data["prescriptions"][0])
        self.assertLess(len(previous.content), 16 * 1024)
        claims = self.client.get(path, {"view": "unclaimed"}, **headers)
        self.assertEqual([row["id"] for row in claims.data["unclaimed"]], [str(unclaimed.pk)])
        self.assertEqual(claims.data["prescriptions"], [])
        guest = self.start_guest()
        self.assertEqual(self.terminal_call("get", "prescriptions/history/", token=guest).status_code, 403)

    def test_revoked_prescription_order_disappears_from_ready_reads(self):
        claim(self.user, self.rx.pk)
        with patch.object(provider, "saved_cards", return_value=[{"last_four": "1118"}]), patch.object(
                provider, "create_session", return_value=("test", "https://payments.kashier.io/session/test?mode=test")):
            checkout = self.buy()
        self.assertEqual(checkout.status_code, 200, checkout.data)
        order_id = checkout.data["order"]["id"]
        Order.objects.filter(pk=order_id).update(
            paid_at=timezone.now(), collection_required=True, collection_deadline=timezone.now() + timedelta(days=1),
        )
        Order.objects.get(pk=order_id).payments.update(status="SUCCEEDED")
        history = "/api/v1/terminals/orders/history/"
        headers = {**self.headers, "HTTP_AUTHORIZATION": "Bearer " + self.token}
        self.assertEqual(self.client.get(history, {"view": "ready"}, **headers).data["results"][0]["id"], order_id)
        summary = self.terminal_call("get", "orders/summary/")
        self.assertEqual(summary.data["ready_order_id"], order_id)
        self.rx.revoked_at = timezone.now()
        self.rx.save(update_fields=["revoked_at"])
        self.assertEqual(self.client.get(history, {"view": "ready"}, **headers).data["results"], [])
        self.assertIsNone(self.terminal_call("get", "orders/summary/").data["ready_order_id"])
        self.assertFalse(self.terminal_call("get", f"orders/{order_id}/").data["can_collect"])

    def test_mismatched_phone_cannot_claim(self):
        self.rx.patient_phone_number="+201111111111";self.rx.save()
        self.assertEqual(self.terminal_call("post",self.path+"claim/").status_code,404)

    def test_checkout_retry_payment_and_balance_conservation(self):
        claim(self.user,self.rx.pk)
        body=self.body()
        before=get_cart(user_id=self.user.pk,terminal=self.terminal,raw_token=self.token)
        with patch.object(provider,"saved_cards",return_value=[{"last_four":"1118"}]), patch.object(provider,"create_session",
                return_value=("terminal-rx-session","https://payments.kashier.io/session/terminal-rx-session?mode=test")) as create:
            first=self.buy(body);second=self.buy(body)
        self.assertEqual(first.status_code,200,first.data)
        self.assertEqual(first.data["order"]["id"],second.data["order"]["id"])
        self.assertTrue(first.cookies)
        create.assert_called_once()
        order=Order.objects.get(pk=first.data["order"]["id"])
        self.assertEqual(order.channel,"TERMINAL")
        self.assertIsNotNone(order.terminal_session_id)
        self.assertFalse(order.collection_required)
        self.assertEqual(line_balance(self.line)["held_packs"],2)
        mark_paid(order.pk)
        from apps.payments.services.payment_services import fulfil_paid_terminal
        fulfil_paid_terminal(order.pk)
        self.assertEqual(line_balance(self.line)["dispensed_packs"],2)
        self.assertEqual(line_balance(self.line)["available_packs"],1)
        self.assertEqual(get_cart(user_id=self.user.pk,terminal=self.terminal,raw_token=self.token),before)
        changed=body|{"lines":[{"line_id":self.line.pk,"quantity":1}]}
        self.assertEqual(self.buy(changed).status_code,409)

    def test_missing_card_and_outage_do_not_reserve(self):
        claim(self.user,self.rx.pk)
        with patch.object(provider,"saved_cards",return_value=[]):
            self.assertEqual(self.buy().status_code,400)
        with patch.object(provider,"saved_cards",side_effect=provider.ProviderUnavailable()):
            self.assertEqual(self.buy().status_code,503)
        self.assertFalse(Order.objects.exists())

    def test_expired_or_excess_selection_does_not_reserve(self):
        claim(self.user,self.rx.pk)
        with patch.object(provider,"saved_cards",return_value=[{"last_four":"1118"}]):
            self.assertEqual(self.buy(self.body()|{"lines":[{"line_id":self.line.pk,"quantity":4}]}).status_code,409)
            self.rx.refresh_from_db();self.rx.expires_at=timezone.now()-timedelta(days=1);self.rx.save()
            self.assertEqual(self.buy().status_code,409)
        self.assertFalse(Order.objects.exists())
