"""Owner-reviewed changes to physical stock holds for paid collection orders."""
from collections import Counter
from datetime import timedelta
from hashlib import sha256
import json
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import F, Sum
from django.utils import timezone

from apps.accounts.security.errors import AuthError
from apps.operations.audit import record_activity
from apps.orders.models import Order, ReservationRequest, StockReservation
from apps.prescriptions.customer_services import invalid_order_prescription
from apps.terminals.models import Terminal
from .collection_services import _plan, _quantities


Status = ReservationRequest.Status


def _open(order, now):
    return (order.status == Order.Status.PENDING and order.customer_id and order.paid_at
            and order.collection_required and order.collection_reserved_until
            and order.collection_deadline > now)


def _items(lines, quantities):
    products = {}
    for line in lines:
        item = products.setdefault(line.product_id, {"line_id": line.pk, "name_en": line.product_name_en_snapshot,
            "name_ar": line.product_name_ar_snapshot, "quantity": 0})
        item["quantity"] += quantities.get(str(line.pk), 0)
    return [item for item in products.values() if item["quantity"]]


def _preview(order, now, *, request=None, lock=False):
    mode = "RESERVE_AGAIN"
    if not _open(order, now) or invalid_order_prescription(order, lock=lock):
        return "CLOSED", mode, None, [], []
    held = {}
    if order.collection_reserved_until > now:
        held = {str(row["order_product_id"]): row["quantity"] for row in StockReservation.objects.filter(
            order_product__order=order, status="ACTIVE").values("order_product_id").annotate(quantity=Sum("quantity"))}
        if held:
            mode = "EXTEND"
    # Previously paid orders carry their original interval in the two dates.
    duration = timedelta(seconds=order.collection_reservation_seconds) if order.collection_reservation_seconds else (
        order.collection_reserved_until - order.paid_at)
    end = min(now + duration, order.collection_deadline)
    if end <= (order.collection_reserved_until if held else now):
        return "AT_DEADLINE", mode, end, [], []
    product_limits = None
    if request:
        product_limits = Counter()
        for line in order.items.all():
            product_limits[line.product_id] += request.requested_quantities.get(str(line.pk), 0)
    try:
        lines, allocations = _plan(order, order.terminal, now, lock=lock, line_limits=held or None,
                                   product_limits=product_limits,
                                   through=timezone.localdate(end, ZoneInfo("Africa/Cairo")))
    except AuthError:
        return "UNAVAILABLE", mode, end, [], []
    return "AVAILABLE" if allocations else "UNAVAILABLE", mode, end, lines, allocations


def _offer(mode, order, quantities):
    # Dates shown as an estimate move with the review time. Consent binds to the
    # current hold, phase and exact pack counts, which must be rechecked on write.
    payload = [mode, order.collection_reserved_until.isoformat(), dict(quantities)]
    return sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def _view(order, now, request=None):
    eligibility, mode, end, lines, allocations = _preview(
        order, now, request=request if request and request.status == Status.PENDING else None)
    quantities = _quantities(allocations)
    all_lines = list(order.items.all())
    items = _items(all_lines, quantities)
    last_approval = request if request and request.status == Status.APPROVED else (
        order.reservation_requests.filter(status=Status.APPROVED).order_by("-pk").first())
    return {
        "availability": eligibility, "mode": mode,
        "offer": _offer(mode, order, quantities) if quantities else None,
        "items": items, "proposed_until": end,
        "reserved_until": order.collection_reserved_until, "deadline": order.collection_deadline,
        "remaining_packs": sum(line.quantity_requested - line.quantity_dispensed - line.quantity_refunded for line in lines),
        "request_id": request.pk if request else None, "status": request.status if request else None,
        "approved_until": request.approved_until if request else None,
        "decided_at": request.decided_at if request else None,
        "hold_started_at": last_approval.decided_at if last_approval else order.paid_at,
        "approved_items": _items(all_lines, request.approved_quantities)
        if request and request.status == Status.APPROVED else [],
    }


def hub_details(order, *, alternatives=False):
    if not order.collection_reserved_until:
        return None
    request = order.reservation_requests.order_by("-pk").first()
    now = timezone.now()
    result = _view(order, now, request)
    result["alternatives"] = []
    if alternatives and (result["availability"] == "UNAVAILABLE" or (
            result["availability"] == "AVAILABLE" and result["mode"] == "RESERVE_AGAIN"
            and sum(row["quantity"] for row in result["items"]) < result["remaining_packs"])):
        for terminal in Terminal.objects.filter(is_disabled=False, maintenance_enabled=False).exclude(pk=order.terminal_id):
            try:
                _, allocations = _plan(order, terminal, now, lock=False)
            except AuthError:
                continue
            count = sum(_quantities(allocations).values())
            if count:
                result["alternatives"].append({"name": terminal.display_name, "address_en": terminal.address_en,
                    "address_ar": terminal.address_ar, "pack_count": count, "latitude": terminal.latitude,
                    "longitude": terminal.longitude})
    return result


@transaction.atomic
def submit(*, order_id, customer_id, submission_id, offer, reason):
    order = Order.objects.select_for_update().filter(pk=order_id, customer_id=customer_id).first()
    if not order:
        raise AuthError("This order could not be found.", 404)
    previous = order.reservation_requests.order_by("-pk").first()
    if (previous and previous.status == Status.PENDING
            or order.reservation_requests.filter(submission_id=submission_id).exists()):
        return order
    if previous and previous.status == Status.REFUSED:
        raise AuthError("The reservation request for this order was declined.", 409)
    order.terminal = Terminal.objects.select_for_update().get(pk=order.terminal_id)
    now = timezone.now()
    if not _open(order, now):
        raise AuthError("This order is no longer available for a reservation.", 409)
    eligibility, mode, _, _, allocations = _preview(order, now, lock=True)
    quantities = _quantities(allocations)
    if eligibility != "AVAILABLE" or offer != _offer(mode, order, quantities):
        raise AuthError("Stock availability changed. Review the available packs and try again.", 409)
    from apps.observability.frontend_maintenance import App, guard_entry
    guard_entry(App.HUB)
    if order.collection_deadline <= timezone.now():
        raise AuthError("This order is no longer available for a reservation.", 409)
    order.reservation_requests.create(submission_id=submission_id, reason=reason,
        requested_quantities=dict(quantities), next_check_at=now + timedelta(minutes=1))
    return order


def actionable_requests(now):
    rows = ReservationRequest.objects.filter(status=Status.PENDING, order__status=Order.Status.PENDING,
        order__collection_deadline__gt=now).select_related("order__terminal", "order__customer__user").order_by("created_at", "pk")
    for request in rows.iterator(chunk_size=100):
        _, mode, _, _, allocations = _preview(request.order, now, request=request)
        if allocations:
            yield request, mode


def owner_details(request, now):
    order = request.order
    return {**_view(order, now, request), "order_id": order.pk, "order_number": order.order_number,
            "customer_name": order.customer.user.get_full_name(), "kiosk": order.terminal.display_name,
            "created_at": request.created_at, "reason": request.reason,
            "requested_items": _items(order.items.all(), request.requested_quantities)}


def due_requests(now):
    return ReservationRequest.objects.filter(status=Status.PENDING, next_check_at__lte=now).order_by("next_check_at", "pk")


@transaction.atomic
def reconcile_request(request_id):
    order_id = ReservationRequest.objects.values_list("order_id", flat=True).get(pk=request_id)
    order = Order.objects.select_for_update().get(pk=order_id)
    request = order.reservation_requests.select_for_update().get(pk=request_id)
    now = timezone.now()
    if request.status != Status.PENDING or not request.next_check_at or request.next_check_at > now:
        return
    order.terminal = Terminal.objects.select_for_update().get(pk=order.terminal_id)
    eligibility, _, _, lines, _ = _preview(order, now, request=request, lock=True)
    if eligibility in ("CLOSED", "AT_DEADLINE"):
        request.status = Status.CLOSED
    elif eligibility == "UNAVAILABLE" and lines:
        # Temporary service downtime yields no inventory evidence. Keep the request
        # open until stock can actually be checked.
        request.status = Status.UNAVAILABLE
    if request.status != Status.PENDING:
        request.decided_at = now
        request.next_check_at = None
        record_activity(action="reservation_request.close", target_type="order", target_id=order.pk,
                        metadata={"new_state": request.status})
    else:
        request.next_check_at = now + timedelta(minutes=1)
    request.save(update_fields=["status", "decided_at", "next_check_at"])


@transaction.atomic
def decide(request_id, actor, decision, offer):
    order_id = ReservationRequest.objects.filter(pk=request_id).values_list("order_id", flat=True).first()
    if not order_id:
        raise AuthError("This reservation request could not be found.", 404)
    order = Order.objects.select_for_update().get(pk=order_id)
    request = order.reservation_requests.select_for_update().get(pk=request_id)
    if request.status != Status.PENDING:
        return request, False
    order.terminal = Terminal.objects.select_for_update().get(pk=order.terminal_id)
    now = timezone.now()
    eligibility, mode, end, _, allocations = _preview(order, now, request=request, lock=True)
    quantities = _quantities(allocations)
    if eligibility in ("CLOSED", "AT_DEADLINE") or order.collection_deadline <= timezone.now():
        request.status = Status.CLOSED
    elif not quantities:
        request.status = Status.UNAVAILABLE
    elif offer != _offer(mode, order, quantities):
        return request, True
    elif decision == "refuse":
        request.status = Status.REFUSED
    else:
        request.status = Status.APPROVED
        request.approved_until = end
        request.approved_quantities = dict(quantities)
        request.next_email_at = now
        held = StockReservation.objects.filter(order_product__order=order, status="ACTIVE")
        batches = Counter()
        for line, stock, quantity in allocations:
            batches[line.pk, stock.pk] += quantity
        for row in held.order_by("pk"):
            quantity = batches.pop((row.order_product_id, row.stock_id), 0)
            if quantity:
                row.quantity = quantity
                row.expires_at = end
                row.save(update_fields=["quantity", "expires_at"])
            else:
                row.status = "RELEASED"
                row.save(update_fields=["status"])
        StockReservation.objects.bulk_create([
            StockReservation(order_product_id=line_id, stock_id=stock_id, quantity=quantity, expires_at=end)
            for (line_id, stock_id), quantity in batches.items()
        ])
        if not order.collection_reservation_seconds:
            order.collection_reservation_seconds = int((order.collection_reserved_until - order.paid_at).total_seconds())
        order.collection_reserved_until = end
        order.save(update_fields=["collection_reserved_until", "collection_reservation_seconds"])
        from .collection_reminders import reschedule_release
        reschedule_release(order)
    request.decided_at = now
    request.next_check_at = None
    request.save(update_fields=["status", "decided_at", "approved_until", "approved_quantities", "next_email_at", "next_check_at"])
    record_activity(actor=actor, action="reservation_request.decide", target_type="order", target_id=order.pk,
                    metadata={"new_state": request.status, "quantity": sum(request.approved_quantities.values())})
    return request, False
