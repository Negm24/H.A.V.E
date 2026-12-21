from datetime import timedelta
from uuid import uuid4

from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.accounts.services.customer_services.registration import create_customer_account
from apps.accounts.tests.helpers import SessionFixtures
from apps.orders.models import Order
from apps.orders.services.summary_services import collection_summary
from apps.payments.models import PaymentTransaction
from apps.terminals.models import Terminal


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class CollectionSummaryTests(SessionFixtures, TestCase):
    def setUp(self):
        self.setup_sessions()
        self.other_terminal = Terminal.objects.create(serial_number="OTHER", display_name="Other machine",
            address_en="Other", address_ar="أخرى", latitude=0, longitude=0, device_credential_hash="f" * 64)

    def order(self, **changes):
        values = dict(customer_id=self.user.pk, terminal=self.terminal, channel="HUB", collection_required=True,
            subtotal="10.00", customer_payable_amount="10.00", email_receipt_to=self.user.email,
            idempotency_key=str(uuid4()), checkout_fingerprint="a" * 64, cart_version="version",
            expires_at=timezone.now() + timedelta(minutes=10), paid_at=timezone.now(),
            collection_deadline=timezone.now() + timedelta(hours=24))
        return Order.objects.create(**(values | changes))

    def test_only_paid_pending_unexpired_collection_orders_count_with_machine_guidance(self):
        self.order()
        self.order(terminal=self.other_terminal)
        self.order(paid_at=None)
        self.order(collection_deadline=timezone.now() - timedelta(seconds=1))
        self.order(status="REVIEW_REQUIRED")
        self.order(status="COMPLETED")
        self.order(collection_required=False)
        result = collection_summary(self.user.pk, self.terminal)
        self.assertEqual((result["awaiting_collection_count"], result["at_terminal_count"], result["elsewhere_count"]), (2, 1, 1))
        self.assertEqual({row["serial_number"] for row in result["collection_terminals"]}, {self.terminal.pk, self.other_terminal.pk})
        self.assertEqual(collection_summary("other-customer")["awaiting_collection_count"], 0)

    def test_summary_routes_require_account_and_never_renew_terminal_activity(self):
        self.order()
        access = self.hub_login().json()["access_token"]
        hub = self.client.get("/api/v1/hub/orders/summary/", HTTP_AUTHORIZATION="Bearer " + access)
        self.assertEqual(hub.status_code, 200)
        self.assertEqual(hub.json()["awaiting_collection_count"], 1)
        guest = self.start_guest()
        endpoint = "/api/v1/terminals/orders/summary/"
        self.assertEqual(self.client.get(endpoint, HTTP_AUTHORIZATION="Bearer " + guest, **self.headers).status_code, 401)
        token = self.terminal_login(guest).json()["session_token"]
        before = self.state()
        result = self.client.get(endpoint, HTTP_AUTHORIZATION="Bearer " + token, **self.headers)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["at_terminal_count"], 1)
        self.assertEqual(self.state(), before)

    def test_history_reads_match_summary_and_scope_to_authenticated_customer_and_device(self):
        here = self.order()
        elsewhere = self.order(terminal=self.other_terminal)
        unpaid = self.order(collection_required=False, paid_at=None)
        other = create_customer_account(first_name="Other", last_name="Customer", phone_number="01123456789",
            email="other@example.test", date_of_birth=self.user.customer.date_of_birth, pin="4826")
        self.order(customer_id=other.pk)
        self.order(customer_id=None, channel="TERMINAL")
        self.order(collection_deadline=timezone.now() - timedelta(seconds=1))
        PaymentTransaction.objects.create(order=unpaid, operation="CAPTURE", amount="10.00",
            checkout_url="https://payments.kashier.io/session/fixture", idempotency_key="history-test-payment")
        guest = self.start_guest()
        path = "/api/v1/terminals/orders/history/"
        self.assertEqual(self.client.get(path, HTTP_AUTHORIZATION="Bearer " + guest, **self.headers).status_code, 401)
        token = self.terminal_login(guest).data["session_token"]
        headers = {**self.headers, "HTTP_AUTHORIZATION": "Bearer " + token}
        before = self.state()
        for view, expected in [("ready", here), ("elsewhere", elsewhere), ("unpaid", unpaid)]:
            response = self.client.get(path, {"view": view}, **headers)
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual([row["id"] for row in response.data["results"]], [str(expected.pk)])
            self.assertEqual(response.data["results"][0]["can_collect"], view == "ready")
        self.assertEqual(self.state(), before)
        self.assertEqual(self.client.get(path, {"page": 0}, **headers).status_code, 400)
        self.assertEqual(self.client.get(path, {"view": "other"}, **headers).status_code, 400)
        summary = collection_summary(self.user.pk, self.terminal)
        self.assertEqual(summary["ready_order_id"], str(here.pk))
        self.assertEqual([place["serial_number"] for place in summary["ready_elsewhere_terminals"]], [self.other_terminal.pk])
        self.order()
        self.assertIsNone(collection_summary(self.user.pk, self.terminal)["ready_order_id"])

    def test_order_history_remains_a_bounded_projection_for_long_histories(self):
        original = self.order()
        token = self.terminal_login(self.start_guest()).data["session_token"]
        headers = {**self.headers, "HTTP_AUTHORIZATION": "Bearer " + token}
        path = "/api/v1/terminals/orders/history/"
        with CaptureQueriesContext(connection) as short:
            first = self.client.get(path, **headers)
        self.assertEqual(first.status_code, 200, first.data)
        self.assertIsNone(first.data["next"])
        for _ in range(220):
            self.order(status="COMPLETED")
        with CaptureQueriesContext(connection) as long:
            result = self.client.get(path, **headers)
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(len(long), len(short))
        self.assertEqual(len(result.data["results"]), 20)
        self.assertLess(len(result.content), 16 * 1024)
        self.assertNotIn("receipt", result.data["results"][0])
        self.assertNotIn("items", result.data["results"][0])
        self.assertNotIn("email_receipt_to", result.data["results"][0])
        self.assertEqual(result.data["next"], 2)
        second = self.client.get(path, {"page": 2}, **headers)
        first_ids = {row["id"] for row in result.data["results"]}
        self.assertTrue(first_ids.isdisjoint(row["id"] for row in second.data["results"]))
        last = self.client.get(path, {"page": 12}, **headers)
        self.assertEqual([row["id"] for row in last.data["results"]], [str(original.pk)])
        self.assertIsNone(last.data["next"])

    def test_hub_history_filters_before_paging_and_matches_ready_shortcut(self):
        ready = self.order(terminal=self.other_terminal)
        self.order(customer_id=None, channel="TERMINAL")
        self.order(collection_deadline=timezone.now() - timedelta(seconds=1))
        headers = {"HTTP_AUTHORIZATION": "Bearer " + self.hub_login().json()["access_token"]}
        summary = "/api/v1/hub/orders/summary/"
        history = "/api/v1/hub/orders/history/"
        self.assertEqual(self.client.get(history).status_code, 401)
        with CaptureQueriesContext(connection) as short:
            self.assertEqual(self.client.get(history, **headers).status_code, 200)
        for _ in range(101):
            self.order(status="COMPLETED")
        with CaptureQueriesContext(connection) as long:
            page = self.client.get(history, **headers)
        self.assertEqual(len(short), len(long))
        self.assertEqual(len(page.data["results"]), 20)
        self.assertEqual(page.data["next"], 2)
        self.assertLess(len(page.content), 16 * 1024)
        self.assertNotIn("items", page.data["results"][0])
        self.assertNotIn("receipt", page.data["results"][0])

        self.assertEqual(self.client.get(summary, **headers).data["ready_order_id"], str(ready.pk))
        rows = self.client.get(history, {"view": "ready"}, **headers).data["results"]
        self.assertEqual([row["id"] for row in rows], [str(ready.pk)])
        self.assertEqual(rows[0]["terminal"]["display_name"], self.other_terminal.display_name)
        self.order()
        self.assertIsNone(self.client.get(summary, **headers).data["ready_order_id"])
