"""Order-scoped pickup passes. Device access never grants customer login."""
from datetime import timedelta
import secrets
from django.db import transaction
from django.utils import timezone
from apps.accounts.security.errors import AuthError
from apps.accounts.security.permissions import eligible_customer
from apps.accounts.security.tokens import token_hash
from apps.accounts.models import User
from apps.orders.models import Order, PickupPass
from apps.orders.services.order_services import fulfil_order
from apps.terminals.models import Terminal
from apps.terminals.services.maintenance import live_session, require_customer_access


def active_pickup(terminal):
    return PickupPass.objects.filter(order__terminal=terminal, status="SCANNED",
                                     expires_at__gt=timezone.now()).exists()


def _eligible(order):
    if (not order.customer_id or not eligible_customer(order.customer.user)
            or not order.collection_required or not order.paid_at
            or order.status != "PENDING" or not order.collection_deadline
            or order.collection_deadline <= timezone.now()):
        raise AuthError("This order is not available for pickup.", 409)
    from apps.prescriptions.customer_services import invalid_order_prescription
    if invalid_order_prescription(order):
        raise AuthError("This prescription is no longer valid. Check the refund status in Hub.", 409)


@transaction.atomic
def issue_pass(user, order_id):
    verified_version = user.customer.credential_changed_at.isoformat()
    user = User.objects.select_for_update().get(pk=user.pk)
    if user.customer.credential_changed_at.isoformat() != verified_version:
        raise AuthError("Session changed. Sign in again.", 401)
    order = Order.objects.select_for_update().filter(pk=order_id, customer_id=user.pk).first()
    if not order:
        raise AuthError("Order not found.", 404)
    Terminal.objects.select_for_update().get(pk=order.terminal_id)
    _eligible(order)
    order.pickup_passes.filter(status__in=["ISSUED", "SCANNED"]).update(status="REPLACED")
    raw = secrets.token_urlsafe(32)
    row = PickupPass.objects.create(order=order, token_hash=token_hash(raw),
        credential_version=user.customer.credential_changed_at.isoformat(),
        device_credential_hash=order.terminal.device_credential_hash,
        expires_at=min(timezone.now() + timedelta(minutes=3), order.collection_deadline))
    return {"code": "HAVE-PICKUP:" + raw, "expires_at": row.expires_at, "order_id": order.pk}


def _find(code):
    import re
    if not re.fullmatch(r"HAVE-PICKUP:[A-Za-z0-9_-]{43}", code):
        raise AuthError("Invalid pickup code.", 400)
    row = PickupPass.objects.filter(token_hash=token_hash(code.split(":", 1)[1])).first()
    if not row:
        raise AuthError("Pickup code not found. Generate a new code in Hub.", 404)
    return row


def pickup(terminal, code, action):
    row = _find(code)
    # Check the assignment before exposing any order data.
    if row.order.terminal_id != terminal.pk:
        raise AuthError("Present this code at the Kiosk selected in Hub.", 409)
    with transaction.atomic():
        User.objects.select_for_update().get(pk=row.order.customer_id)
        order = Order.objects.select_for_update().get(pk=row.order_id)
        machine = Terminal.objects.select_for_update().get(pk=terminal.pk)
        row = PickupPass.objects.select_for_update().get(pk=row.pk)
        user = order.customer.user
        if (not eligible_customer(user) or row.credential_version != user.customer.credential_changed_at.isoformat()
                or row.device_credential_hash != machine.device_credential_hash
                or terminal.device_credential_hash != machine.device_credential_hash):
            raise AuthError("Pickup authorization changed. Sign in to Hub again.", 403)
        if (row.status == "COMPLETED" and action == "confirm" and order.status == "COMPLETED"
                and row.expires_at > timezone.now()):
            return _result(row, order, include_phone=True)
        if row.status == "DISMISSED" and action == "dismiss" and row.expires_at > timezone.now() and order.status == "PENDING":
            return _result(row, order, include_phone=True)
        if row.expires_at <= timezone.now() or row.status not in ("ISSUED", "SCANNED"):
            raise AuthError("This pickup code has expired or was closed. Generate a new code in Hub.", 409)
        require_customer_access(machine)
        if machine.is_disabled:
            raise AuthError("This Kiosk is unavailable.", 409)
        if live_session(machine, include_pickup=False) is not False:
            raise AuthError("This Kiosk is in use or its session state cannot be checked. Please wait.", 409)
        if PickupPass.objects.filter(order__terminal=machine, status="SCANNED",
                expires_at__gt=timezone.now()).exclude(pk=row.pk).exists():
            raise AuthError("Another pickup is being confirmed. Please wait.", 409)
        _eligible(order)
        if action == "scan":
            row.status = "SCANNED"
            row.scanned_at = timezone.now()
            row.save(update_fields=["status", "scanned_at"])
        elif action == "dismiss":
            if row.status != "SCANNED":
                raise AuthError("Scan this code first.", 409)
            row.status = "DISMISSED"
            row.save(update_fields=["status"])
        elif action == "confirm":
            if row.status != "SCANNED":
                raise AuthError("Scan this code first.", 409)
            # The same order/terminal locks serialize QR, manual collection and cancellation.
            order = fulfil_order(order.pk, terminal=machine)
            row.status = "COMPLETED"
            row.save(update_fields=["status"])
        return _result(row, order, include_phone=action in ("confirm", "dismiss"))


def _result(row, order, *, include_phone=False):
    return {"status": row.status, "reference_suffix": order.order_number[-8:],
            "pack_count": sum(line.quantity_requested for line in order.items.all()),
            "expires_at": row.expires_at,
            "phone_number": order.customer.user.phone_number if include_phone else None}
