"""Customer claims and per-supply prescription balances.

Reservation writers lock Terminal, then Prescription rows in primary-key order.
Order state transitions serialize on Order before taking those same locks.
"""
from django.db import transaction
from django.db.models import Q, Sum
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
        total=Sum("quantity_requested"))["total"] or 0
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
    user = row.customer.user
    return {
        "id": str(row.pk), "reference": row.reference, "status": status,
        "issued_at": row.issued_at, "expires_at": row.expires_at,
        "claimed_at": row.claimed_at, "doctor": row.snapshot["doctor"],
        "clinic": row.snapshot["clinic"], "lines": result,
        "patient": {"first_name": user.first_name, "last_name": user.last_name,
                    "date_of_birth": row.customer.date_of_birth},
        "orders": [str(pk) for pk in row.lines.filter(order_items__isnull=False)
                   .values_list("order_items__order_id", flat=True).distinct()],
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


def invalid_order_prescription(order):
    """Caller holds Order then Terminal. Keep revocation serialized through dispense."""
    ids = order.items.exclude(prescription_line=None).values_list("prescription_line__prescription_id", flat=True)
    rows = list(Prescription.objects.select_for_update().filter(pk__in=ids).order_by("pk"))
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
        items__prescription_line__isnull=False).filter(invalid).values_list("pk", flat=True).distinct()[:100]
    for pk in list(ids):
        with transaction.atomic():
            order = Order.objects.select_for_update().get(pk=pk)
            Terminal.objects.select_for_update().get(pk=order.terminal_id)
            if order.status in ("PENDING", "REVIEW_REQUIRED") and invalid_order_prescription(order):
                _cancel_locked(order, "PRESCRIPTION_INVALID")
