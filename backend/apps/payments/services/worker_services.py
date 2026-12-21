"""Restart-safe database work discovery; no queue-only financial work."""
import logging
import time

from django.db import close_old_connections
from django.db.models import F, Q
from django.utils import timezone

from apps.accounts.security.errors import AuthError
from apps.orders.models import Order, Receipt
from apps.orders.services.cart_cleanup import clear_paid_cart, pending_cart_cleanups
from apps.orders.services.notification_services import send_order_notice
from apps.orders.services.order_services import expire_orders
from apps.orders.services.receipt_services import deliver_receipt
from apps.payments.models import PaymentTransaction
from apps.payments.services.payment_services import reconcile, process_refund, request_refund, fulfil_paid_terminal
from apps.observability.worker_state import check_stop, progress
from apps.operations.services.actions import run_pending_actions

logger = logging.getLogger(__name__)
_registration_cleanup_at = 0.0


def _registration_cleanup():
    """Independent, bounded private-file cleanup; never block financial recovery."""
    global _registration_cleanup_at
    now = time.monotonic()
    if now < _registration_cleanup_at:
        return
    _registration_cleanup_at = now + 60
    try:
        from apps.accounts.services.doctor_services.registration_drafts import cleanup_registrations
        cleanup_registrations()
    except Exception:
        logger.error('Private registration cleanup deferred; it will be retried.')


def _run(work, stats, name):
    check_stop()
    progress(counts=stats)
    try:
        work()
        stats[name] += 1
    except AuthError:
        # Domain operations persist review/deadline outcomes where required.
        stats["errors"] += 1
    except Exception:
        stats["errors"] += 1
        # Do not log provider responses, credentials or personal recipient data.
        logger.error("Order maintenance operation failed; durable work remains pending (%s).", name)
    progress(counts=stats)
    check_stop()


def run_cycle():
    check_stop()
    progress()
    close_old_connections()
    _registration_cleanup()
    from apps.prescriptions.customer_services import cancel_invalid_paid_orders
    cancel_invalid_paid_orders()
    now = timezone.now()
    from apps.orders.services.collection_services import release_due_collection_stock
    from apps.orders.services.collection_reminders import due_approvals, due_reminders, send_approval, send_reminder
    from apps.orders.services.reservation_requests import due_requests, reconcile_request
    stats = {name: 0 for name in ("support_actions", "reconciled", "fulfilled", "expired", "refund_requested",
                                  "refunded", "receipts", "notices", "reservation_requests", "cart_cleanups", "errors")}
    check_stop()
    stats["support_actions"] = run_pending_actions(limit=20)
    progress(counts=stats)
    check_stop()
    due = PaymentTransaction.objects.filter(status__in=["PENDING", "UNKNOWN"], next_attempt_at__lte=now).filter(
        Q(lease_until__isnull=True) | Q(lease_until__lte=now))
    for pk in list(due.filter(operation="CAPTURE").values_list("pk", flat=True)[:100]):
        _run(lambda pk=pk: reconcile(pk), stats, "reconciled")
    for order_id in pending_cart_cleanups().order_by("paid_at", "pk").values_list("pk", flat=True)[:100]:
        _run(lambda order_id=order_id: clear_paid_cart(order_id), stats, "cart_cleanups")
    # A process may stop after verified payment commit but before simulated dispense.
    for pk in list(Order.objects.filter(collection_required=False, status="PENDING", paid_at__isnull=False).values_list("pk", flat=True)[:100]):
        _run(lambda pk=pk: fulfil_paid_terminal(pk), stats, "fulfilled")
    check_stop()
    try:
        release_due_collection_stock(now)
        stats["expired"] = len(expire_orders(now=now))
    except Exception:
        stats["errors"] += 1
        logger.error("Order expiry maintenance failed; it will be retried.")
    for order in Order.objects.filter(status="CANCELLED", paid_at__isnull=False, total_paid__gt=F("total_refunded")).exclude(
            payments__operation="REFUND")[:100]:
        _run(lambda order=order: request_refund(order), stats, "refund_requested")
    for pk in list(due.filter(operation="REFUND").values_list("pk", flat=True)[:100]):
        _run(lambda pk=pk: process_refund(pk), stats, "refunded")
    for pk in list(Receipt.objects.filter(email_sent_at__isnull=True).exclude(order__email_receipt_to="").filter(
            Q(next_email_at__isnull=True) | Q(next_email_at__lte=now)).values_list("pk", flat=True)[:100]):
        _run(lambda pk=pk: deliver_receipt(pk), stats, "receipts")
    expiry_notices = Order.objects.filter(status="CANCELLED", cancellation_reason="COLLECTION_EXPIRED",
        paid_at__isnull=False, expiry_email_sent_at__isnull=True).exclude(email_receipt_to="").filter(
        Q(expiry_email_next_attempt_at__isnull=True) | Q(expiry_email_next_attempt_at__lte=now)).filter(
        Q(expiry_email_lease_until__isnull=True) | Q(expiry_email_lease_until__lte=now))
    for pk in list(expiry_notices.values_list("pk", flat=True)[:100]):
        _run(lambda pk=pk: send_order_notice(pk, "expiry"), stats, "notices")
    refund_notices = Order.objects.filter(status="CANCELLED", total_refunded__gt=0, payments__operation="REFUND",
        payments__status="SUCCEEDED", refund_email_sent_at__isnull=True).exclude(email_receipt_to="").filter(
        Q(refund_email_next_attempt_at__isnull=True) | Q(refund_email_next_attempt_at__lte=now)).filter(
        Q(refund_email_lease_until__isnull=True) | Q(refund_email_lease_until__lte=now))
    for pk in list(refund_notices.values_list("pk", flat=True)[:100]):
        _run(lambda pk=pk: send_order_notice(pk, "refund"), stats, "notices")
    for pk in list(due_reminders(now).values_list("pk", flat=True)[:100]):
        _run(lambda pk=pk: send_reminder(pk), stats, "notices")
    for pk in list(due_approvals(now).values_list("pk", flat=True)[:100]):
        _run(lambda pk=pk: send_approval(pk), stats, "notices")
    for pk in list(due_requests(now).values_list("pk", flat=True)[:100]):
        _run(lambda pk=pk: reconcile_request(pk), stats, "reservation_requests")
    progress(counts=stats, completed=True, state="idle")
    return stats
