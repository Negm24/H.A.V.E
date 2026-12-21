from datetime import timedelta

from django.test import TestCase, override_settings

from apps.operations.models import ActivityEntry
from apps.orders.services.order_services import mark_paid

from .helpers import OperationsFixtures


@override_settings(FLEXIBLE_COLLECTION_ENABLED=False, COLLECTION_RESERVATION_SECONDS=259200,
    COLLECTION_WINDOW_SECONDS=5184000, PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class CollectionPolicyTests(OperationsFixtures, TestCase):
    endpoint = "orders/collection-policy/"

    def setUp(self):
        self.setup_operations()

    def test_owner_edits_policy_only_for_newly_paid_orders(self):
        url = "/api/v1/owner/" + self.endpoint
        self.assertEqual(self.client.get(url).status_code, 403)
        current = self.admin.get(url).json()
        self.assertFalse(current["enabled"])
        old = mark_paid(self.reserve().pk)
        change = {**current, "enabled": True, "reservation_seconds": 48 * 3600}
        self.assertEqual(self.admin.patch(url, change, format="json").status_code, 403)
        invalid = self.admin_post(self.endpoint, {**change, "window_seconds": 1}, method="patch")
        self.assertEqual(invalid.status_code, 400)
        result = self.admin_post(self.endpoint, change, method="patch")
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(self.admin.get(url).json(), result.json())
        self.assertEqual(self.admin_post(self.endpoint, change, method="patch").status_code, 409)
        new = mark_paid(self.reserve().pk)
        old.refresh_from_db()
        self.assertIsNone(old.collection_reserved_until)
        self.assertEqual(old.collection_deadline - old.paid_at, timedelta(days=1))
        self.assertEqual(new.collection_reserved_until - new.paid_at, timedelta(hours=48))
        self.assertEqual(new.collection_deadline - new.paid_at, timedelta(days=60))
        self.assertEqual(ActivityEntry.objects.get(action="collection_policy.update").actor, self.owner)
