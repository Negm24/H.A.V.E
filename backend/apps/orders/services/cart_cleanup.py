"""Consume the basket version associated with a verified payment."""
from django.utils import timezone

from apps.carts.security.state import clear_purchased_cart
from apps.orders.models import Order


def pending_cart_cleanups():
    return Order.objects.filter(
        paid_at__isnull=False, cart_cleanup_completed_at__isnull=True,
    ).exclude(status=Order.Status.CANCELLED)


def clear_paid_cart(order_id):
    order = pending_cart_cleanups().filter(pk=order_id).first()
    if order is None:
        return
    # Redis compares the version atomically. Retrying after interruption leaves
    # newer edits and other visitors' baskets intact.
    preserved = clear_purchased_cart(order) is False
    Order.objects.filter(pk=order_id, cart_cleanup_completed_at__isnull=True).update(
        cart_cleanup_completed_at=timezone.now(), cart_preserved=preserved,
    )
