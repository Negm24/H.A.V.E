import time
from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4

from django.core.management import call_command
from django.db import transaction
from django.test import TestCase, override_settings
from django.utils import timezone
from redis.exceptions import ConnectionError
from rest_framework.test import APIClient

from apps.accounts.security.errors import AuthError
from apps.accounts.services.owner_services.registration import create_owner_account
from apps.accounts.tests.helpers import SESSIONS, SessionFixtures
from apps.observability import frontend_maintenance as maintenance
from apps.observability.models import Observation
from apps.observability.reporting import capture_machine_history
from apps.operations.models import ActivityEntry
from apps.orders.models import Order
from apps.payments.models import PaymentTransaction
from apps.terminals.models import Terminal
from apps.terminals.services.heartbeat import heartbeat_key


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class FrontendMaintenanceTests(SessionFixtures, TestCase):
    def setUp(self):
        self.setup_sessions()

    def order(self, **changes):
        return Order(**(dict(
            customer=self.user.customer, terminal=self.terminal, channel="HUB", subtotal="30.00",
            customer_payable_amount="30.00", email_receipt_to="buyer@example.test",
            cart_version="original", idempotency_key=uuid4().hex, checkout_fingerprint="test",
            expires_at=timezone.now() + timedelta(minutes=15),
        ) | changes))

    def test_gateway_notifications_follow_committed_transitions(self):
        with patch.object(maintenance, "get_redis_client") as redis, patch.object(maintenance, "check_upstream"):
            with self.captureOnCommitCallbacks(execute=True) as callbacks:
                with transaction.atomic():
                    maintenance.change_mode("advisor", True)
                    transaction.set_rollback(True)
            self.assertFalse(callbacks)
            redis.return_value.publish.assert_not_called()
            with self.captureOnCommitCallbacks(execute=True):
                record = maintenance.change_mode("advisor", True)
                with patch.object(maintenance.timezone, "now", return_value=record["requested_at"] + timedelta(seconds=6)):
                    maintenance.finish_drains()
                maintenance.change_mode("advisor", False)
                redis.return_value.publish.assert_not_called()
            self.assertEqual(redis.return_value.publish.call_count, 3)
            redis.return_value.publish.assert_called_with(maintenance.MODE_CHANNEL, "changed")

    def test_only_open_checkouts_protect_hub_under_a_thousand_orders(self):
        now = timezone.now()
        Order.objects.bulk_create([self.order() for _ in range(112)] + [
            self.order(collection_required=True, paid_at=now, collection_deadline=now + timedelta(days=1))
            for _ in range(888)
        ])
        maintenance.change_mode("hub", True)
        record = maintenance.state("hub")
        self.assertEqual(maintenance.protected_count(record, now), 112)
        self.assertFalse(maintenance.hub_order_continues(record, Order.objects.filter(paid_at__isnull=False).first().pk))
        with self.assertRaises(AuthError):
            maintenance.guard_entry("hub")
        with patch.object(maintenance.timezone, "now", return_value=now + timedelta(minutes=16)):
            maintenance.finish_drains()
        self.assertEqual(maintenance.state("hub").mode, "maintenance")

    def test_home_app_is_the_current_payment_app_and_late_payment_does_not_hold_drain(self):
        order = self.order(channel="TERMINAL")
        order.save()
        PaymentTransaction.objects.create(order=order, operation="CAPTURE", amount="30.00",
                                          idempotency_key=uuid4().hex, return_app="HUB")
        maintenance.change_mode("hub", True)
        record = maintenance.state("hub")
        self.assertTrue(maintenance.hub_order_continues(record, order.pk))
        paid = record.requested_at + timedelta(seconds=5)
        Order.objects.filter(pk=order.pk).update(paid_at=paid)
        self.assertEqual(maintenance.protected_count(record, paid + timedelta(seconds=30)), 1)
        self.assertEqual(maintenance.protected_count(record, paid + timedelta(seconds=61)), 0)
        late = order.expires_at + timedelta(seconds=1)
        Order.objects.filter(pk=order.pk).update(paid_at=late)
        self.assertEqual(maintenance.protected_count(record, late), 0)

    def test_terminal_drain_honours_a_payment_extension_and_rejects_a_new_visit(self):
        token = self.start_guest()
        now = time.time()
        self.change_state(started_at=now - 1000, payment_deadline=now + 120, payment_limit=now + 300)
        maintenance.change_mode("kiosk", True)
        record = maintenance.state("kiosk")
        self.assertEqual(self.client.post(SESSIONS, **self.headers).status_code, 503)
        auth = {**self.headers, "HTTP_AUTHORIZATION": "Bearer " + token}
        self.assertEqual(self.client.post(SESSIONS + "activity/", **auth).status_code, 200)
        self.assertTrue(maintenance.kiosk_continues(self.terminal))
        self.assertEqual(maintenance.protected_count(record, timezone.now()), 1)
        self.change_state(payment_answer_by=now - 1)
        self.assertFalse(maintenance.kiosk_continues(self.terminal))
        dispensing = self.order(channel="TERMINAL", status="DISPENSING")
        dispensing.save()
        self.assertEqual(maintenance.protected_count(record, timezone.now()), 1)
        dispensing.status = "COMPLETED"
        dispensing.save(update_fields=["status"])
        with patch.object(maintenance, "get_redis_client", side_effect=ConnectionError):
            self.assertIsNone(maintenance.protected_count(record, timezone.now()))
        with patch.object(maintenance.timezone, "now", return_value=record.requested_at + timedelta(seconds=6)):
            maintenance.finish_drains()
        self.assertEqual(maintenance.state("kiosk").mode, "maintenance")

    def test_owner_request_and_local_admin_recovery_are_audited(self):
        path = "/api/v1/owner/technical/frontend-maintenance/"
        self.assertIn(self.client.get(path).status_code, [401, 403])
        owner = create_owner_account(first_name="Test", last_name="Owner", phone_number="01112345678",
                                     email="operator@example.test", password="Orchid-River-Sample-4826!")
        client = APIClient()
        client.force_authenticate(owner)
        clicked = client.patch(path + "admin/", {"enabled": True}, format="json")
        self.assertEqual(clicked.status_code, 200, clicked.data)
        self.assertEqual(clicked.data["mode"], "draining")
        self.assertTrue(ActivityEntry.objects.filter(actor=owner, action="frontend.maintenance.request", target_id="admin").exists())
        self.assertEqual(client.patch(path + "admin/", {"enabled": False}, format="json").status_code, 503)
        with patch.object(maintenance, "check_upstream", side_effect=AuthError("Still down", 409)):
            with self.assertRaises(AuthError):
                maintenance.change_mode("admin", False, local=True)
        with patch.object(maintenance, "check_upstream") as check:
            call_command("restore_frontend", "admin")
        check.assert_called_once_with("admin")
        self.assertEqual(maintenance.state("admin").mode, "live")
        self.assertTrue(ActivityEntry.objects.filter(action="frontend.maintenance.restore_local", target_id="admin").exists())

    def test_machine_history_is_independent_and_does_not_backfill(self):
        now = timezone.now()
        other = Terminal.objects.create(serial_number="NEVER-REPORTED", display_name="Fictional kiosk",
                                        latitude="30.00", longitude="31.00")
        self.redis.set(heartbeat_key(self.terminal.pk), now.isoformat())
        capture_machine_history()
        capture_machine_history()
        rows = dict(Observation.objects.filter(kind="machine").values_list("target", "payload"))
        self.assertEqual(rows[self.terminal.pk]["state"], "Online")
        self.assertEqual(rows[other.pk]["state"], "No report yet")
        self.assertEqual(Observation.objects.filter(kind="machine").count(), 2)
        self.assertFalse(Observation.objects.filter(kind="service").exists())
        with patch.object(maintenance.timezone, "now", return_value=now + timedelta(minutes=3)):
            capture_machine_history()
        self.assertEqual(Observation.objects.filter(kind="machine").count(), 4)
        self.assertEqual(Observation.objects.filter(kind="machine", target=self.terminal.pk).latest("minute").payload["state"], "Offline")
