"""Paid collection entitlements and atomic simulated pickups."""
from collections import Counter, defaultdict
from datetime import timedelta
from uuid import uuid4

from django.conf import settings
from django.core import signing
from django.db import transaction
from django.db.models import F, Min, Sum
from django.utils import timezone

from apps.accounts.security.errors import AuthError
from apps.catalogue.models import Product
from apps.orders.models import CollectionAllocation, CollectionPickup, Order, StockReservation
from apps.terminals.models import Terminal, TerminalStock
from apps.terminals.services.expiry import expiry_today
from apps.terminals.services.maintenance import require_customer_access
from .collection_policy import collection_policy


def set_collection_dates(order):
    policy = collection_policy() if order.customer_id else None
    if policy and policy.enabled:
        deadline = order.paid_at + timedelta(seconds=policy.window_seconds)
        rx_expiry = order.items.aggregate(expiry=Min("prescription_line__prescription__expires_at"))["expiry"]
        order.collection_deadline = min(deadline, max(order.paid_at, rx_expiry)) if rx_expiry else deadline
        order.collection_reserved_until = min(order.collection_deadline,
            order.paid_at + timedelta(seconds=policy.reservation_seconds))
        order.collection_reservation_seconds = policy.reservation_seconds
        from .collection_reminders import schedule_reminders
        schedule_reminders(order)
    else:
        order.collection_deadline = order.paid_at + timedelta(seconds=settings.ORDER_COLLECTION_SECONDS)
    StockReservation.objects.filter(order_product__order=order, status="ACTIVE").update(
        expires_at=order.collection_reserved_until or order.collection_deadline)


def _release_locked(order, now):
    if order.collection_reserved_until <= now:
        return StockReservation.objects.filter(order_product__order=order, status="ACTIVE").update(status="RELEASED")
    return 0


def release_due_collection_stock(now):
    due = Order.objects.filter(collection_reserved_until__lte=now, status="PENDING",
        items__reservations__status="ACTIVE").order_by("collection_reserved_until", "pk").values_list("pk", flat=True).distinct()[:100]
    for order_id in list(due):
        with transaction.atomic():
            order = Order.objects.select_for_update().get(pk=order_id)
            if order.status == "PENDING":
                Terminal.objects.select_for_update().get(pk=order.terminal_id)
                _release_locked(order, now)


def lock_machines(order, terminal):
    machines = {machine.pk: machine for machine in Terminal.objects.select_for_update().filter(
        pk__in={order.terminal_id, terminal.pk}).order_by("pk")}
    machine = machines[terminal.pk]
    if terminal.device_credential_hash != machine.device_credential_hash:
        raise AuthError("This kiosk's authorization changed. Try again.", 403)
    return machine


def _plan(order, machine, now, *, lock=True, through=None, line_limits=None, product_limits=None):
    from .order_services import _locked_inventory
    from apps.prescriptions.customer_services import invalid_order_prescription

    require_customer_access(machine)
    if (machine.is_disabled or not order.customer_id or not order.collection_required or not order.collection_reserved_until
            or not order.paid_at or order.status != "PENDING" or order.collection_deadline <= now
            or invalid_order_prescription(order, lock=lock)):
        raise AuthError("This order is no longer available for pickup.", 409)

    lines = list(order.items.filter(quantity_requested__gt=F("quantity_dispensed") + F("quantity_refunded")).order_by("pk"))
    product_query = Product.objects.filter(
        pk__in={line.product_id for line in lines}, is_active=True, category__is_active=True,
    ).order_by("pk")
    if lock:
        product_query = product_query.select_for_update(of=("self",))
    products = {row.pk: row for row in product_query}
    slots, stocks = _locked_inventory(machine, products, lock=lock)
    reservations = StockReservation.objects.filter(status="ACTIVE",
        stock_id__in=[row.pk for row in stocks])
    held_by_stock = dict(reservations.values("stock_id").annotate(
        total=Sum("quantity")).values_list("stock_id", "total"))
    own = {(line_id, stock_id): quantity for line_id, stock_id, quantity in
           reservations.filter(order_product__order=order).values_list("order_product_id", "stock_id", "quantity")}
    slot_totals = Counter()
    today = expiry_today()
    expired_slots = set()
    for row in stocks:
        slot_totals[row.terminal_slot_id] += row.quantity_on_hand
        if row.quantity_on_hand and row.batch.expiry_date < today:
            expired_slots.add(row.terminal_slot_id)

    eligible = defaultdict(list)
    free = {}
    for row in sorted(stocks, key=lambda row: (row.batch.expiry_date, row.pk)):
        slot = slots[row.terminal_slot_id]
        if (slot.is_enabled and slot.pk not in expired_slots and slot_totals[slot.pk] <= slot.capacity
                and row.batch.product_id == slot.product_id and row.batch.expiry_date >= (through or today)
                and row.quantity_on_hand >= held_by_stock.get(row.pk, 0)):
            eligible[slot.product_id].append(row)
            free[row.pk] = row.quantity_on_hand - held_by_stock.get(row.pk, 0)

    allocations = []
    for line in lines:
        product = products.get(line.product_id)
        if not product or product.requires_prescription and not line.prescription_line_id:
            continue
        remaining = line.quantity_requested - line.quantity_dispensed - line.quantity_refunded
        if line_limits is not None:
            remaining = min(remaining, line_limits.get(str(line.pk), 0))
        if product_limits is not None:
            remaining = min(remaining, product_limits.get(line.product_id, 0))
        requested = remaining
        candidates = eligible[line.product_id]
        for row in candidates:
            count = min(remaining, own.get((line.pk, row.pk), 0))
            if count:
                allocations.append((line, row, count))
                remaining -= count
        for row in candidates:
            count = min(remaining, free[row.pk])
            if count:
                allocations.append((line, row, count))
                free[row.pk] -= count
                remaining -= count
            if not remaining:
                break
        if product_limits is not None:
            product_limits[line.product_id] -= requested - remaining
    return lines, allocations


def _quantities(allocations):
    quantities = Counter()
    for line, _, quantity in allocations:
        quantities[str(line.pk)] += quantity
    return quantities


def quote_locked(order, machine, scope):
    from .order_services import _outcome_after_commit
    now = timezone.now()
    lines, allocations = _plan(order, machine, now)
    quantities = _quantities(allocations)
    total = sum(quantities.values())
    remaining = sum(line.quantity_requested - line.quantity_dispensed - line.quantity_refunded for line in lines) - total
    held = StockReservation.objects.filter(order_product__order=order, status="ACTIVE",
        expires_at__gt=now).values("order_product_id").annotate(total=Sum("quantity"))
    still_reserved = sum(max(0, row["total"] - quantities[str(row["order_product_id"])]) for row in held)
    if not total and order.collection_reserved_until <= now:
        _outcome_after_commit("order.collection_no_stock")
    items = {}
    for line in lines:
        count = quantities[str(line.pk)]
        if count:
            item = items.setdefault(line.product_id, {"line_id": line.pk,
                "name_en": line.product_name_en_snapshot, "name_ar": line.product_name_ar_snapshot, "quantity": 0})
            item["quantity"] += count
    return {
        "quote": signing.dumps({"id": str(uuid4()), "order": str(order.pk), "machine": machine.pk,
            "scope": scope, "quantities": dict(quantities), "remaining": remaining}, salt="orders.collection"),
        "pack_count": total,
        "remaining_pack_count": remaining,
        "remaining_reserved_pack_count": still_reserved,
        "reserved_until": order.collection_reserved_until if still_reserved else None,
        "reservation_kiosk": order.terminal.display_name,
        "items": list(items.values()),
    }


def confirm_locked(order, machine, scope, quote):
    from .order_services import _outcome_after_commit
    try:
        consent = signing.loads(quote, salt="orders.collection")
    except signing.BadSignature:
        raise AuthError("Check the packs available here again.", 409) from None
    if (consent["order"], consent["machine"], consent["scope"]) != (str(order.pk), machine.pk, scope):
        raise AuthError("Check the packs available here again.", 409)
    if order.collections.filter(pk=consent["id"]).exists():
        return order
    try:
        signing.loads(quote, salt="orders.collection", max_age=180)
    except signing.SignatureExpired:
        raise AuthError("The pickup confirmation expired. Check availability again.", 409) from None
    now = timezone.now()
    # All stock movement and the simulated dispense confirmation commit together.
    # Hardware would need its own durable command and reconciliation before this commit.
    lines, allocations = _plan(order, machine, now)
    quantities = _quantities(allocations)
    remaining = sum(line.quantity_requested - line.quantity_dispensed - line.quantity_refunded for line in lines) - sum(quantities.values())
    if not quantities or quantities != consent["quantities"] or remaining != consent["remaining"]:
        raise AuthError("Stock changed. Check the packs available here again.", 409)
    _release_locked(order, now)
    pickup = CollectionPickup.objects.create(pk=consent["id"], order=order, terminal=machine, confirmed_at=now)
    CollectionAllocation.objects.bulk_create([
        CollectionAllocation(pickup=pickup, order_product=line, stock=row, quantity=quantity)
        for line, row, quantity in allocations
    ])
    used_stock = Counter()
    used_by_line_and_stock = Counter()
    for line, row, quantity in allocations:
        used_stock[row.pk] += quantity
        used_by_line_and_stock[line.pk, row.pk] += quantity
    for stock_id, quantity in used_stock.items():
        TerminalStock.objects.filter(pk=stock_id).update(quantity_on_hand=F("quantity_on_hand") - quantity,
            updated_at=now, revision=F("revision") + 1)
    holds = defaultdict(list)
    for hold in StockReservation.objects.filter(order_product__order=order, status="ACTIVE").order_by("pk"):
        holds[hold.order_product_id].append(hold)
    for line in lines:
        count = quantities[str(line.pk)]
        if not count:
            continue
        line.quantity_dispensed += count
        line.dispense_confirmed_at = now
        if line.quantity_dispensed == line.quantity_requested:
            line.dispense_status = "SUCCEEDED"
        line.save(update_fields=["quantity_dispensed", "dispense_confirmed_at", "dispense_status"])
        line_holds = holds[line.pk]
        used = {hold.pk: min(hold.quantity, used_by_line_and_stock[line.pk, hold.stock_id]) for hold in line_holds}
        release = count - sum(used.values())
        for hold in line_holds:
            consumed = used[hold.pk]
            released = min(release, hold.quantity - consumed)
            release -= released
            if consumed + released == hold.quantity:
                hold.status = "RELEASED" if released else "CONSUMED"
                hold.save(update_fields=["status"])
            elif consumed or released:
                hold.quantity -= consumed + released
                hold.save(update_fields=["quantity"])
    if all(line.quantity_dispensed == line.quantity_requested for line in lines):
        order.status = "COMPLETED"
        order.completed_at = now
        order.save(update_fields=["status", "completed_at"])
        _outcome_after_commit("order.completed")
        _outcome_after_commit("order.collected")
        if now >= order.collection_reserved_until:
            _outcome_after_commit("order.collection_late")
    return order
