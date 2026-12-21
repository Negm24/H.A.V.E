from django.db import models
from django.db.models import F, Q


class CollectionPolicy(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    enabled = models.BooleanField()
    reservation_seconds = models.PositiveIntegerField()
    window_seconds = models.PositiveIntegerField()
    revision = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.CheckConstraint(condition=Q(id=1, reservation_seconds__gt=0,
            window_seconds__gte=F("reservation_seconds")), name="collection_policy_valid")]


class CollectionPickup(models.Model):
    # The server-generated quote ID is also the idempotency key.
    id = models.UUIDField(primary_key=True, editable=False)
    order = models.ForeignKey("orders.Order", on_delete=models.PROTECT, related_name="collections")
    terminal = models.ForeignKey("terminals.Terminal", on_delete=models.PROTECT)
    confirmed_at = models.DateTimeField()


class CollectionAllocation(models.Model):
    pickup = models.ForeignKey(CollectionPickup, on_delete=models.PROTECT, related_name="allocations")
    order_product = models.ForeignKey("orders.OrderProduct", on_delete=models.PROTECT)
    stock = models.ForeignKey("terminals.TerminalStock", on_delete=models.PROTECT)
    quantity = models.PositiveIntegerField()

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(quantity__gt=0), name="collection_allocation_positive")]


class CollectionReminder(models.Model):
    order = models.ForeignKey("orders.Order", on_delete=models.CASCADE, related_name="collection_reminders")
    kind = models.CharField(max_length=12)
    due_at = models.DateTimeField()
    obsolete_at = models.DateTimeField()
    sent_at = models.DateTimeField(null=True)
    next_attempt_at = models.DateTimeField()
    lease_until = models.DateTimeField(null=True)
    attempts = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["order", "kind"], name="collection_reminder_kind_per_order")]
        indexes = [models.Index(fields=["sent_at", "next_attempt_at"], name="collection_reminder_due_idx")]


class ReservationRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Awaiting approval"
        APPROVED = "APPROVED", "Approved"
        REFUSED = "REFUSED", "Refused"
        UNAVAILABLE = "UNAVAILABLE", "Stock unavailable"
        CLOSED = "CLOSED", "Collection closed"

    order = models.ForeignKey("orders.Order", on_delete=models.PROTECT, related_name="reservation_requests")
    submission_id = models.UUIDField()
    reason = models.CharField(max_length=500, blank=True)
    requested_quantities = models.JSONField()
    approved_quantities = models.JSONField(default=dict)
    status = models.CharField(max_length=11, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True)
    approved_until = models.DateTimeField(null=True)
    next_check_at = models.DateTimeField(null=True)
    email_sent_at = models.DateTimeField(null=True)
    next_email_at = models.DateTimeField(null=True)
    email_lease_until = models.DateTimeField(null=True)
    email_attempts = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["order", "submission_id"], name="reservation_request_submission"),
            models.UniqueConstraint(fields=["order"], condition=Q(status="PENDING"), name="reservation_request_pending"),
        ]
        indexes = [models.Index(fields=["status", "created_at"], name="reservation_request_queue"),
                   models.Index(fields=["next_check_at"], condition=Q(status="PENDING"),
                                name="reservation_request_check"),
                   models.Index(fields=["next_email_at"], condition=Q(email_sent_at__isnull=True),
                                name="reservation_request_email")]
