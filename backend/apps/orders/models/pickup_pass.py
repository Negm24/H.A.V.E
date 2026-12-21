import uuid
from django.db import models


class PickupPass(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    order = models.ForeignKey("orders.Order", on_delete=models.PROTECT, related_name="pickup_passes")
    token_hash = models.CharField(max_length=64, unique=True)
    credential_version = models.CharField(max_length=50)
    device_credential_hash = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    status = models.CharField(max_length=12, default="ISSUED", choices=[
        (value, value) for value in ("ISSUED", "SCANNED", "COMPLETED", "DISMISSED", "REPLACED")
    ])
    scanned_at = models.DateTimeField(null=True, blank=True)
    scanned_terminal = models.ForeignKey("terminals.Terminal", on_delete=models.PROTECT, null=True, blank=True)
    collection_quote = models.TextField(blank=True)

    class Meta:
        indexes = [models.Index(fields=["status", "expires_at"], name="pickup_active_expiry_idx")]
