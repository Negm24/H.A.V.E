"""Order-scoped pickup passes. Device access never grants customer login."""
from datetime import timedelta
import json
from math import ceil
import secrets
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from apps.accounts.security.errors import AuthError
from apps.accounts.security.permissions import eligible_customer
from apps.accounts.security.tokens import token_hash
from apps.accounts.models import User
from apps.orders.models import Order, PickupPass
from apps.orders.services.order_services import fulfil_order
from apps.orders.services.collection_services import confirm_locked, lock_machines, quote_locked
from apps.terminals.models import Terminal
from apps.terminals.services.maintenance import live_session, require_customer_access


def active_pickup(terminal):
    return PickupPass.objects.filter(status="SCANNED", expires_at__gt=timezone.now()).filter(
        Q(scanned_terminal=terminal) | Q(scanned_terminal__isnull=True, order__terminal=terminal)).exists()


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
    now = timezone.now()
    latest = order.pickup_passes.order_by("-created_at").values_list("created_at", flat=True).first()
    if latest and latest + timedelta(seconds=10) > now:
        raise AuthError("Wait before generating another pickup code.", 429,
            retry_after=ceil((latest + timedelta(seconds=10) - now).total_seconds()))
    order.pickup_passes.filter(status__in=["ISSUED", "SCANNED"]).update(status="REPLACED")
    raw = secrets.token_urlsafe(32)
    row = PickupPass.objects.create(order=order, token_hash=token_hash(raw),
        credential_version=user.customer.credential_changed_at.isoformat(),
        device_credential_hash="" if order.collection_reserved_until else order.terminal.device_credential_hash,
        expires_at=min(now + timedelta(minutes=3), order.collection_deadline))
    return {"code": "HAVE-PICKUP:" + raw, "expires_at": row.expires_at, "order_id": order.pk,
        "regenerate_after": row.created_at + timedelta(seconds=10)}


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
    if not row.order.collection_reserved_until and row.order.terminal_id != terminal.pk:
        raise AuthError("Present this code at the Kiosk selected in Hub.", 409)
    with transaction.atomic():
        User.objects.select_for_update().get(pk=row.order.customer_id)
        order = Order.objects.select_for_update().get(pk=row.order_id)
        flexible = bool(order.collection_reserved_until)
        machine = lock_machines(order, terminal) if flexible else Terminal.objects.select_for_update().get(pk=terminal.pk)
        row = PickupPass.objects.select_for_update().get(pk=row.pk)
        if row.scanned_terminal_id and row.scanned_terminal_id != machine.pk:
            raise AuthError("This code is already in use at another kiosk.", 409)
        user = order.customer.user
        if (not eligible_customer(user) or row.credential_version != user.customer.credential_changed_at.isoformat()
                or (not flexible or row.scanned_terminal_id) and row.device_credential_hash != machine.device_credential_hash
                or terminal.device_credential_hash != machine.device_credential_hash):
            raise AuthError("Pickup authorization changed. Sign in to Hub again.", 403)
        if (row.status == "COMPLETED" and action == "confirm" and (flexible or order.status == "COMPLETED")
                and row.expires_at > timezone.now()):
            return _result(row, order, include_phone=True)
        if row.status == "DISMISSED" and action == "dismiss" and row.expires_at > timezone.now() and order.status == "PENDING":
            return _result(row, order, include_phone=True)
        if row.expires_at <= timezone.now() or row.status not in ("ISSUED", "SCANNED"):
            raise AuthError("This pickup code has expired or was closed. Generate a new code in Hub.", 409)
        require_customer_access(machine)
        from apps.observability.frontend_maintenance import guard_entry, guard_kiosk_continuation, App
        if action == "scan" and row.status == "ISSUED":
            guard_entry(App.KIOSK)
        else:
            guard_kiosk_continuation(lock=True)
        if machine.is_disabled:
            raise AuthError("This Kiosk is unavailable.", 409)
        if live_session(machine, include_pickup=False) is not False:
            raise AuthError("This Kiosk is in use or its session state cannot be checked. Please wait.", 409)
        if PickupPass.objects.filter(status="SCANNED", expires_at__gt=timezone.now()).filter(
                Q(scanned_terminal=machine) | Q(scanned_terminal__isnull=True, order__terminal=machine)
                ).exclude(pk=row.pk).exists():
            raise AuthError("Another pickup is being confirmed. Please wait.", 409)
        _eligible(order)
        if action == "scan":
            if row.status == "SCANNED":
                return _result(row, order)
            details = quote_locked(order, machine, str(row.pk)) if flexible else None
            if details and not details["pack_count"]:
                return {**_result(row, order), "status": "UNAVAILABLE", "collection": _public_quote(details)}
            if details:
                row.collection_quote = json.dumps(details, default=str)
                row.scanned_terminal = machine
                row.device_credential_hash = machine.device_credential_hash
            row.status = "SCANNED"
            row.scanned_at = timezone.now()
            row.save(update_fields=["status", "scanned_at", "collection_quote", "scanned_terminal", "device_credential_hash"])
        elif action == "dismiss":
            if row.status != "SCANNED":
                raise AuthError("Scan this code first.", 409)
            row.status = "DISMISSED"
            row.save(update_fields=["status"])
        elif action == "confirm":
            if row.status != "SCANNED":
                raise AuthError("Scan this code first.", 409)
            # The same order/terminal locks serialize QR, manual collection and cancellation.
            if flexible:
                order = confirm_locked(order, machine, str(row.pk), json.loads(row.collection_quote)["quote"])
            else:
                order = fulfil_order(order.pk, terminal=machine)
            row.status = "COMPLETED"
            row.save(update_fields=["status"])
        return _result(row, order, include_phone=action in ("confirm", "dismiss"))


def _result(row, order, *, include_phone=False):
    details = json.loads(row.collection_quote) if row.collection_quote else None
    result = {"status": row.status, "reference_suffix": order.order_number[-8:],
        "pack_count": details["pack_count"] if details else sum(line.quantity_requested for line in order.items.all()),
        "expires_at": row.expires_at,
        "phone_number": order.customer.user.phone_number if include_phone else None}
    if details:
        result["collection"] = _public_quote(details)
    return result


def _public_quote(details):
    return {key: value for key, value in details.items() if key != "quote"}
