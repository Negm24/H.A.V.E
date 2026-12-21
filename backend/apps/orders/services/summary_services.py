"""Separate collection/payment indicators and a combined profile attention count."""
from django.db.models import CharField, Count, Exists, F, Min, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Cast, Coalesce
from django.utils import timezone

from apps.orders.models import Order, OrderProduct
from apps.orders.services.order_services import order_payment_presentation
from apps.payments.models import PaymentTransaction


def collection_orders(orders, now):
    return orders.filter(status=Order.Status.PENDING, paid_at__isnull=False, collection_required=True,
                         collection_deadline__gt=now)


def terminal_collection_orders(orders, now):
    invalid_lines = OrderProduct.objects.filter(order_id=OuterRef("pk"), prescription_line__isnull=False).filter(
        Q(prescription_line__prescription__disputed=True)
        | Q(prescription_line__prescription__revoked_at__isnull=False)
        | Q(prescription_line__prescription__expires_at__lte=now)
        | ~Q(prescription_line__prescription__customer_id=F("order__customer_id"))
    )
    return collection_orders(orders, now).filter(Q(collection_reserved_until__isnull=False)
        | Q(terminal__maintenance_enabled=False, terminal__is_disabled=False)).filter(~Exists(invalid_lines))


def unpaid_orders(orders, now):
    return orders.filter(status=Order.Status.PENDING, paid_at__isnull=True, expires_at__gt=now,
        payments__operation="CAPTURE", payments__status__in=["PENDING", "UNKNOWN"], payments__checkout_url__gt="")


def collection_summary(customer_id, terminal=None):
    now = timezone.now()
    orders = Order.objects.filter(customer_id=customer_id)
    eligible = terminal_collection_orders(orders, now)
    groups = eligible.values("terminal_id", "terminal__display_name").annotate(
        count=Count("pk"), order_id=Min(Cast("pk", output_field=CharField())),
        flexible=Count("pk", filter=Q(collection_reserved_until__isnull=False)),
    ).order_by("terminal_id")
    rows = list(groups)
    places = [{"serial_number": row["terminal_id"], "display_name": row["terminal__display_name"], "count": row["count"]}
              for row in rows]
    total = sum(row["count"] for row in rows)
    current = next((row for row in rows if terminal and row["terminal_id"] == terminal.pk), None)
    here = current["count"] if current else 0
    awaiting_payment = unpaid_orders(orders, now).count()
    result = {"awaiting_collection_count": total, "at_terminal_count": here,
            "elsewhere_count": total - here, "collection_terminals": places,
            "awaiting_payment_count": awaiting_payment, "attention_count": total + awaiting_payment}
    if terminal:
        result["ready_order_id"] = current["order_id"] if here == 1 else None
        result["ready_elsewhere_terminals"] = [place for place in places if place["serial_number"] != terminal.pk]
        result["flexible_collection_count"] = sum(row["flexible"] for row in rows)
    else:
        result["ready_order_id"] = rows[0]["order_id"] if total == 1 else None
    return result


def terminal_order_history(customer_id, terminal, view, page):
    return order_history(Order.objects.filter(customer_id=customer_id), view, page, terminal)


def order_history(orders, view, page, terminal=None):
    now = timezone.now()
    eligible = terminal_collection_orders(orders, now)
    if view == "ready":
        orders = eligible.filter(terminal=terminal) if terminal else eligible
    elif view == "elsewhere":
        orders = eligible.exclude(terminal=terminal)
    elif view == "unpaid":
        orders = unpaid_orders(orders, now)

    payments = PaymentTransaction.objects.filter(order_id=OuterRef("pk"))
    capture = payments.filter(operation=PaymentTransaction.Operation.CAPTURE)
    refunds = payments.filter(operation=PaymentTransaction.Operation.REFUND)
    ready_here = eligible.filter(pk=OuterRef("pk"), terminal=terminal)
    orders = orders.select_related("terminal").only(
        "id", "order_number", "terminal_id", "terminal__display_name", "terminal__maintenance_enabled",
        "terminal__is_disabled", "status", "currency", "created_at", "expires_at", "paid_at",
        "collection_deadline", "collection_reserved_until", "collection_required", "cancellation_reason", "customer_payable_amount",
    ).annotate(capture_status=Subquery(capture.values("status")[:1]),
        refund_status=Subquery(refunds.values("status")[:1]),
        has_checkout=Exists(capture.filter(checkout_url__gt="")),
        can_collect=Exists(ready_here),
    ).order_by("-created_at", "-pk")
    if terminal is None:
        packs = OrderProduct.objects.filter(order_id=OuterRef("pk")).order_by().values("order_id").annotate(
            total=Sum("quantity_requested"),
        ).values("total")
        remaining = OrderProduct.objects.filter(order_id=OuterRef("pk")).order_by().values("order_id").annotate(
            total=Sum(F("quantity_requested") - F("quantity_dispensed") - F("quantity_refunded")),
        ).values("total")
        orders = orders.annotate(pack_count=Coalesce(Subquery(packs), 0),
            remaining_pack_count=Coalesce(Subquery(remaining), 0))
    limit = 20
    offset = (page - 1) * limit
    rows = list(orders[offset:offset + limit + 1])
    result = []
    for order in rows[:limit]:
        payment_state, can_resume = order_payment_presentation(order, order.capture_status, order.has_checkout, now)
        result.append({
            "id": order.pk, "order_number": order.order_number, "status": order.status,
            "terminal": {"serial_number": order.terminal_id, "display_name": order.terminal.display_name},
            "currency": order.currency, "created_at": order.created_at, "expires_at": order.expires_at,
            "paid_at": order.paid_at, "collection_deadline": order.collection_deadline,
            "collection_reserved_until": order.collection_reserved_until,
            "collection_required": order.collection_required, "cancellation_reason": order.cancellation_reason,
            "customer_payable_amount": order.customer_payable_amount, "payment_state": payment_state,
            "payment_status": order.capture_status, "refund_status": order.refund_status,
            "can_collect": order.can_collect, "can_resume": can_resume and (terminal is None or order.terminal_id == terminal.pk),
        })
        if terminal is None:
            result[-1]["pack_count"] = order.pack_count
            result[-1]["remaining_pack_count"] = order.remaining_pack_count if order.status != "CANCELLED" else 0
    return {"results": result, "next": page + 1 if len(rows) > limit else None}
