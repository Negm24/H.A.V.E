"""Customer claims and per-supply prescription balances.

Reservation writers lock Terminal, then Prescription rows in primary-key order.
Order state transitions serialize on Order before taking those same locks.
"""
from django.db import transaction
from django.db.models import Exists, F, OuterRef, Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from apps.accounts.security.errors import AuthError
from apps.accounts.security.permissions import eligible_customer
from apps.catalogue.services.catalogue_services import availability
from apps.terminals.models import TerminalSlot
from apps.terminals.services.expiry import expired_slot_ids
from .models import Prescription, PrescriptionLine


def require_customer(user):
    if not eligible_customer(user) or not user.phone_verified_at:
        raise AuthError("Sign in with your verified customer account.", 403)


def remaining_allowance(records):
    open_lines = PrescriptionLine.objects.filter(prescription_id=OuterRef("pk")).annotate(
        dispensed=Coalesce(Sum("order_items__quantity_dispensed"), 0),
    ).filter(dispensed__lt=F("quantity") * (1 + F("refills")))
    return records.annotate(has_allowance=Exists(open_lines))


@transaction.atomic
def claim(user, prescription_id):
    require_customer(user)
    row = Prescription.objects.select_for_update().filter(pk=prescription_id).first()
    if (not row or row.patient_phone_number != user.phone_number or row.disputed
            or row.customer_id not in (None, user.pk)):
        raise AuthError("This prescription cannot be claimed by this account.", 404)
    if not row.customer_id:
        row.customer_id = user.pk
        row.claimed_at = timezone.now()
        row.save(update_fields=["customer", "claimed_at"])
    return row


def line_balance(line):
    rows = line.order_items.all()
    dispensed = rows.aggregate(total=Sum("quantity_dispensed"))["total"] or 0
    held = rows.filter(order__status__in=["PENDING", "DISPENSING", "REVIEW_REQUIRED"]).aggregate(
        total=Sum(F("quantity_requested") - F("quantity_dispensed")))["total"] or 0
    total_authorized = line.quantity * (1 + line.refills)
    supply = min(dispensed // line.quantity, line.refills + 1)
    remaining = max(0, min(line.quantity - dispensed % line.quantity,
                           total_authorized - dispensed) - held)
    return {
        "authorized_packs": line.quantity, "dispensed_packs": dispensed,
        "held_packs": held, "available_packs": remaining,
        "total_remaining_packs": max(0, total_authorized - dispensed - held),
        "refills_remaining": max(0, line.refills - max(0, (dispensed - 1) // line.quantity)),
        "supply_number": min(supply + 1, line.refills + 1),
    }


def customer_data(row, terminal=None):
    stock = availability(terminal) if terminal else {}
    blocked_slots = set(expired_slot_ids().values_list("terminal_slot_id", flat=True)) if terminal else set()
    snapshot_lines = {item["product_id"]: item for item in row.snapshot["lines"]}
    result = []
    for line in row.lines.select_related("product", "product__category").order_by("pk"):
        product = line.product
        balance = line_balance(line)
        available = stock.get(product.pk, 0) if terminal else None
        eligible = product.is_active and product.category.is_active
        limit = balance["available_packs"]
        if product.max_quantity_per_order is not None:
            limit = min(limit, product.max_quantity_per_order)
        if terminal:
            limit = min(limit, available)
        reason = None
        if not eligible:
            reason = "INACTIVE"
        elif not balance["available_packs"]:
            reason = "ALLOWANCE_HELD" if balance["held_packs"] else "FULLY_DISPENSED"
        elif available == 0:
            slots = set(TerminalSlot.objects.filter(terminal=terminal, product=product).values_list("pk", flat=True))
            reason = "NOT_STOCKED" if not slots else "EXPIRED_STOCK" if slots <= blocked_slots else "OUT_OF_STOCK"
        result.append({
            **snapshot_lines[product.pk], **balance, "id": line.pk,
            "stock_quantity": available, "purchase_limit": limit if eligible else 0,
            "price": format(product.price, ".2f"),
            "image_url": product.image.url if product.image else None,
            "unavailable_reason": reason,
        })
    now = timezone.now()
    status = "DISPUTED" if row.disputed else "REVOKED" if row.revoked_at else "EXPIRED" if row.expires_at <= now else (
        "FULFILLED" if result and all(not item["total_remaining_packs"] and not item["held_packs"] for item in result) else "ACTIVE")
    from apps.orders.models import Order
    linked_orders = Order.objects.filter(items__prescription_line__prescription=row).select_related("terminal").distinct().order_by("-created_at", "-pk")
    order_summaries = [{"id": str(order.pk), "order_number": order.order_number,
        "status": order.status, "paid_at": order.paid_at,
        "collection_deadline": order.collection_deadline,
        **({"at_this_terminal": order.terminal_id == terminal.pk, "collection_required": order.collection_required} if terminal else {}),
        "kiosk_name": order.terminal.display_name,
        "address_en": order.terminal.address_en, "address_ar": order.terminal.address_ar}
        for order in linked_orders]
    user = row.customer.user
    return {
        "id": str(row.pk), "reference": row.reference, "status": status,
        "issued_at": row.issued_at, "expires_at": row.expires_at,
        "claimed_at": row.claimed_at, "doctor": row.snapshot["doctor"],
        "clinic": row.snapshot["clinic"], "lines": result,
        "patient": {"first_name": user.first_name, "last_name": user.last_name,
                    "date_of_birth": row.customer.date_of_birth},
        "orders": [order["id"] for order in order_summaries],
        "order_summaries": order_summaries,
    }


def lock_selection(customer, selection, items):
    """Validate the exact prescription allowances inside stock reservation."""
    if not selection:
        return {}
    ids = [item["line_id"] for item in selection]
    if len(ids) != len(set(ids)):
        raise AuthError("Choose each prescription medicine once.", 400)
    prescription_ids = PrescriptionLine.objects.filter(pk__in=ids).values_list("prescription_id", flat=True)
    prescriptions = {row.pk: row for row in Prescription.objects.select_for_update().filter(
        pk__in=prescription_ids).order_by("pk")}
    lines = list(PrescriptionLine.objects.filter(pk__in=ids).order_by("pk"))
    if len(lines) != len(ids):
        raise AuthError("Prescription medicine not found.", 404)
    quantities = {item["line_id"]: item["quantity"] for item in selection}
    by_product = {}
    for line in lines:
        row = prescriptions[line.prescription_id]
        if (not customer or row.customer_id != customer.pk or row.disputed or row.revoked_at
                or row.expires_at <= timezone.now()):
            raise AuthError("This prescription is no longer eligible for purchase.", 409)
        if line.product_id in by_product or items.get(line.product_id) != quantities[line.pk]:
            raise AuthError("Review the selected prescription quantities.", 400)
        if quantities[line.pk] > line_balance(line)["available_packs"]:
            raise AuthError("Prescription packs are already held or dispensed. Refresh the prescription.", 409)
        by_product[line.product_id] = line
    return by_product


def invalid_order_prescription(order, *, lock=True):
    """Caller holds Order then Terminal. Keep revocation serialized through dispense."""
    ids = order.items.exclude(prescription_line=None).values_list("prescription_line__prescription_id", flat=True)
    rows = Prescription.objects.filter(pk__in=ids).order_by("pk")
    if lock:
        rows = list(rows.select_for_update())
    return any(row.disputed or row.revoked_at or row.expires_at <= timezone.now()
               or row.customer_id != order.customer_id for row in rows)


def cancel_invalid_paid_orders():
    from apps.orders.models import Order
    from apps.orders.services.order_services import _cancel_locked
    from apps.terminals.models import Terminal
    invalid = (Q(items__prescription_line__prescription__revoked_at__isnull=False)
               | Q(items__prescription_line__prescription__expires_at__lte=timezone.now())
               | Q(items__prescription_line__prescription__disputed=True))
    ids = Order.objects.filter(paid_at__isnull=False, status__in=["PENDING", "REVIEW_REQUIRED"],
        items__prescription_line__isnull=False).exclude(
            status="REVIEW_REQUIRED", collection_reserved_until__isnull=False,
        ).filter(invalid).values_list("pk", flat=True).distinct()[:100]
    for pk in list(ids):
        with transaction.atomic():
            order = Order.objects.select_for_update().get(pk=pk)
            Terminal.objects.select_for_update().get(pk=order.terminal_id)
            if (order.status == "PENDING" or order.status == "REVIEW_REQUIRED" and not order.collection_reserved_until
                    ) and invalid_order_prescription(order):
                _cancel_locked(order, "PRESCRIPTION_INVALID")


def collection_coverage(row):
    """One fleet snapshot; query count does not grow with the number of machines."""
    from collections import Counter
    from apps.terminals.models import Terminal
    from apps.terminals.services.maintenance import service_action_blocker
    lines = list(row.lines.select_related("product", "product__category"))
    from apps.orders.models import OrderProduct
    # Group held and dispensed allowances once, across every line of this prescription.
    dispensed, held = Counter(), Counter()
    for item in OrderProduct.objects.filter(prescription_line__in=lines).values("prescription_line_id").annotate(
            dispensed=Sum("quantity_dispensed"),
            held=Sum(F("quantity_requested") - F("quantity_dispensed"),
                filter=Q(order__status__in=["PENDING", "DISPENSING", "REVIEW_REQUIRED"]))):
        key = item["prescription_line_id"]
        dispensed[key] = item["dispensed"] or 0
        held[key] = item["held"] or 0
    needed = []
    for line in lines:
        remaining = max(0, min(line.quantity - dispensed[line.pk] % line.quantity,
            line.quantity * (1 + line.refills) - dispensed[line.pk]) - held[line.pk])
        if remaining:
            product = line.product
            cap = product.max_quantity_per_order
            needed.append((product.pk, remaining, product.is_active and product.category.is_active,
                           remaining if cap is None else min(remaining, cap)))
    stock = availability(by_terminal=True, product_ids=[line.product_id for line in lines])
    active = not (row.disputed or row.revoked_at or row.expires_at <= timezone.now())
    blocker = service_action_blocker()
    result = []
    for terminal in Terminal.objects.order_by("serial_number"):
        limits = [min(limit, stock.get((terminal.pk, pk), 0)) if eligible else 0
                  for pk, remaining, eligible, limit in needed]
        open_for_collection = active and not (terminal.is_disabled or terminal.maintenance_enabled or blocker)
        state = "none"
        if open_for_collection and needed:
            state = "all" if all(limit >= line[1] for limit, line in zip(limits, needed)) else "some" if any(limits) else "none"
        result.append({"serial_number": terminal.serial_number, "coverage": state})
    return result
