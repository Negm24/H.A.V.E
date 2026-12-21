"""Opt-in real frontend/backend acceptance against Django's separate test database.

The browser runner reads only fictional fixture data from /tmp. Kashier is a
controlled provider adapter here. Normal test discovery never waits for a browser.
"""
import json
import os
import time
from pathlib import Path
from unittest import skipUnless
from unittest.mock import patch
from uuid import uuid4
from django.test import LiveServerTestCase, override_settings
from django.utils import timezone

from apps.accounts.security.state import get_redis_client
from apps.orders.models import Order
from apps.payments.models import PaymentTransaction
from apps.payments.security.return_authorization import live_terminal_session
from apps.payments.services.payment_services import reconcile
from . import test_customer_purchases as fixtures


@skipUnless(os.environ.get("PRESCRIPTION_BROWSER_LIVE") == "true", "Opt-in isolated browser acceptance")
@override_settings(ALLOWED_HOSTS=["localhost", "backend", "127.0.0.1", "testserver"],
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class CustomerBrowserAcceptance(LiveServerTestCase):
    host = "0.0.0.0"

    def setUp(self):
        prefix = "have:test:prescription-browser:" + uuid4().hex + ":"
        override = override_settings(AUTH_REDIS_PREFIX=prefix)
        override.enable()
        self.addCleanup(override.disable)
        redis = get_redis_client()
        def cleanup():
            keys = list(redis.scan_iter(match=prefix + "*"))
            if keys:
                redis.delete(*keys)
        self.addCleanup(cleanup)
        fixtures.CustomerPurchaseTests.setUp(self)
        snapshot = self.rx.snapshot
        snapshot["doctor"] = {"first_name":"Fictional", "last_name":"Doctor", "name_ar":"طبيب تجريبي"}
        snapshot["clinic"] = {"name":"Fictional Clinic", "name_ar":"عيادة تجريبية", "address":"Example address", "address_ar":"عنوان تجريبي"}
        snapshot["lines"][0].update(strength=self.product.strength, dosage_form=self.product.dosage_form,
                                     pack_description=self.product.pack_description)
        self.rx.snapshot = snapshot
        self.rx.save()

    def test_real_customer_claim_payment_and_idle_pickup(self):
        ready = Path("/tmp/prescription-browser-ready.json")
        done = Path("/tmp/prescription-browser-done.json")
        done.unlink(missing_ok=True)
        def create_session(order, return_url):
            return "fictional-" + str(order.pk), "https://payments.kashier.io/session/" + str(order.pk) + "?mode=test"
        def verify_order(order, session_id):
            # Let Terminal enter its hosted checkout before the controlled
            # provider confirms payment. Hub still returns immediately.
            if order.channel == "TERMINAL":
                session = live_terminal_session(order.terminal, order.terminal_session_id, order.customer_id)
                if not session or session.get("payment_order") != str(order.pk):
                    return {"state":"UNKNOWN"}
            return {"state":"PAID", "provider_reference":"fictional-" + str(order.pk)}
        with patch("apps.payments.services.kashier_services.saved_cards", return_value=[{"last_four":"1118"}]), patch("apps.payments.services.kashier_services.configuration", return_value=("fictional-key", "fictional-secret", "fictional-merchant", "https://example.test")), patch(
                "apps.payments.services.kashier_services.create_session", side_effect=create_session), patch(
                "apps.payments.services.kashier_services.verify_order", side_effect=verify_order):
            ready.write_text(json.dumps({"origin":f"http://backend:{self.server_thread.port}",
                "rx_id":str(self.rx.pk),"serial":self.terminal.pk,"device_key":"fictional-browser-reader",
                "phone":"01012345678","pin":"4826"}))
            from apps.accounts.security.tokens import token_hash
            self.terminal.device_credential_hash = token_hash("fictional-browser-reader")
            self.terminal.save(update_fields=["device_credential_hash"])
            deadline = time.monotonic() + 180
            while time.monotonic() < deadline and not done.exists():
                for pk in PaymentTransaction.objects.filter(operation="CAPTURE", status__in=["PENDING", "UNKNOWN"]).values_list("pk", flat=True):
                    PaymentTransaction.objects.filter(pk=pk).update(next_attempt_at=timezone.now())
                    reconcile(pk, force=True)
                time.sleep(0.25)
            ready.unlink(missing_ok=True)
            self.assertTrue(done.exists(), "Browser acceptance did not report completion")
            result = json.loads(done.read_text())
            self.assertTrue(result.get("passed"), "Browser acceptance failed")
            self.assertEqual(Order.objects.get(customer=self.user.customer).status, "COMPLETED")
            self.stock.refresh_from_db()
            self.assertEqual(self.stock.quantity_on_hand, 10)
