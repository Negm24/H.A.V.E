"""Planned frontend closures. Payment and machine authorization stay authoritative."""
import time
import logging
from datetime import timedelta
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from django.db import transaction
from django.db.models import Exists, F, OuterRef, Q
from django.utils import timezone
from redis.exceptions import RedisError

from apps.accounts.security.errors import AuthError
from apps.accounts.security.state import get_redis_client
from apps.orders.models import CollectionPickup, Order, PickupPass
from apps.payments.models import PaymentTransaction
from apps.terminals.models import Terminal
from apps.terminals.security.state import session_key
from apps.terminals.services.maintenance import session_is_live

from .models import FrontendMaintenance
from .services import activity

App = FrontendMaintenance.App
Mode = FrontendMaintenance.Mode
UPSTREAMS = {
    App.HUB: ("http://hub:5174/", "hub"),
    App.KIOSK: ("http://kiosk:5173/", "kiosk"),
    App.ADVISOR: ("http://advisor:5175/advisor/", "advisor"),
    App.ADMIN: ("http://admin:5176/", "admin"),
}
RESULT_GRACE = timedelta(seconds=60)
MAINTENANCE_MESSAGE = "This app is in maintenance at the moment. Please try again shortly."
MODE_CHANNEL = "have:frontend-modes:changed"
logger = logging.getLogger(__name__)


def state(app, *, lock=False):
    if lock:
        record, _ = FrontendMaintenance.objects.select_for_update().get_or_create(pk=app)
        return record
    return FrontendMaintenance.objects.filter(pk=app).first() or FrontendMaintenance(app=app)


def guard_entry(app):
    """The caller holds an atomic transaction through session/order creation."""
    if state(app, lock=True).mode != Mode.LIVE:
        raise AuthError(MAINTENANCE_MESSAGE, 503, retry_after=15)


def guard_kiosk_continuation(*, lock=False):
    if state(App.KIOSK, lock=lock).mode == Mode.MAINTENANCE:
        raise AuthError(MAINTENANCE_MESSAGE, 503, retry_after=15)


def _flows_started_in(app):
    attempts = PaymentTransaction.objects.filter(order_id=OuterRef("pk"), operation="CAPTURE")
    return Q(Exists(attempts.filter(return_app=app))) | (
        Q(channel=app) & ~Q(Exists(attempts.exclude(return_app="")))
    )


def _recent_outcomes(since, now):
    # A short result window lets a customer see a confirmation. A late payment
    # still reconciles, but cannot keep the app open indefinitely.
    cutoff = max(since, now - RESULT_GRACE)
    return (Q(paid_at__gte=cutoff, paid_at__lte=F("expires_at")) |
            Q(cancelled_at__gte=cutoff, cancelled_at__lte=F("expires_at"), paid_at__isnull=True))


def hub_flows(record, now):
    return Order.objects.filter(_flows_started_in("HUB"), created_at__lte=record.requested_at).filter(
        Q(status="PENDING", paid_at__isnull=True, expires_at__gt=now) |
        _recent_outcomes(record.requested_at, now)
    )


def hub_order_continues(record, order_id):
    return record.mode == Mode.LIVE or (
        record.mode == Mode.DRAINING and hub_flows(record, timezone.now()).filter(pk=order_id).exists()
    )


def guard_hub_resume(order_id):
    if not hub_order_continues(state(App.HUB, lock=True), order_id):
        raise AuthError(MAINTENANCE_MESSAGE, 503, retry_after=15)


def kiosk_visits(record, terminals, now):
    """One sample of active devices, regardless of the number of browser tabs."""
    terminals = list(terminals)
    if not terminals:
        return set()
    ids = [row.pk for row in terminals]
    sessions = get_redis_client().mget([session_key(serial) for serial in ids])
    active = {row.pk for row, raw in zip(terminals, sessions) if session_is_live(row, raw, now.timestamp())}
    scanned = PickupPass.objects.filter(status="SCANNED", expires_at__gt=now)
    active.update(scanned.filter(scanned_terminal_id__in=ids).values_list("scanned_terminal_id", flat=True))
    active.update(scanned.filter(scanned_terminal__isnull=True, order__terminal_id__in=ids)
                  .values_list("order__terminal_id", flat=True))
    active.update(CollectionPickup.objects.filter(
        terminal_id__in=ids, confirmed_at__gte=max(now - RESULT_GRACE, record.requested_at),
    ).values_list("terminal_id", flat=True))
    active.update(Order.objects.filter(terminal_id__in=ids, status="DISPENSING")
                  .values_list("terminal_id", flat=True))
    recent = Order.objects.filter(terminal_id__in=ids, created_at__lte=now).filter(
        Q(completed_at__gte=max(now - RESULT_GRACE, record.requested_at)) |
        (_flows_started_in("TERMINAL") & _recent_outcomes(record.requested_at, now))
    )
    active.update(recent.values_list("terminal_id", flat=True))
    return active


def kiosk_continues(terminal):
    record = state(App.KIOSK)
    if record.mode == Mode.LIVE:
        return None
    if record.mode == Mode.MAINTENANCE:
        return False
    try:
        return terminal.pk in kiosk_visits(record, [terminal], timezone.now())
    except (RedisError, OSError, ValueError, TypeError, KeyError):
        # Unknown session evidence does not reset a possibly active visit.
        return None


def protected_count(record, now):
    if record.mode != Mode.DRAINING:
        return 0
    if record.app == App.HUB:
        return hub_flows(record, now).count()
    if record.app == App.KIOSK:
        try:
            return len(kiosk_visits(record, Terminal.objects.filter(is_disabled=False), now))
        except (RedisError, OSError, ValueError, TypeError, KeyError):
            return None
    return 0


def owner_data(record):
    return {
        "app": record.app, "mode": record.mode, "requested_at": record.requested_at,
        "updated_at": record.updated_at, "active_flows": protected_count(record, timezone.now()),
    }


def _set_mode(record, mode, *, actor, action):
    previous = record.mode
    record.mode = mode
    record.updated_at = timezone.now()
    if mode == Mode.DRAINING:
        record.requested_at = record.updated_at
    elif mode == Mode.LIVE:
        record.requested_at = None
    record.save(update_fields=["mode", "updated_at", "requested_at"])
    activity(actor, action, record.app, "SUCCEEDED", {"previous_state": previous, "new_state": mode},
             target_type="frontend")
    transaction.on_commit(_notify_gateway)


def _notify_gateway():
    try:
        get_redis_client().publish(MODE_CHANNEL, "changed")
    except (RedisError, OSError):
        logger.warning("Unable to notify the frontend gateway. Its next scheduled refresh will recover the state.")


def check_upstream(app):
    url, product = UPSTREAMS[app]
    try:
        headers = {"Host": f"localhost:{urlsplit(url).port}"}
        request = Request(url, headers=headers)
        with urlopen(request, timeout=3) as response:
            ready = (response.status == 200 and response.headers.get_content_type() == "text/html"
                     and f'data-app="{product}"'.encode() in response.read(65536))
        if ready:
            with urlopen(Request(url + "src/main.tsx", headers=headers), timeout=3) as entry:
                ready = entry.status == 200 and entry.headers.get_content_type() in {"text/javascript", "application/javascript"}
    except OSError:
        ready = False
    if not ready:
        raise AuthError("The app could not be reached. Start its frontend and try restoring access again.", 409)


def change_mode(app, enable, *, actor=None, local=False):
    if app not in App.values:
        raise AuthError("Choose a frontend app.", 404)
    if not enable and not local and app == App.ADMIN and state(app).mode != Mode.LIVE:
        raise AuthError("Restore Admin access with the local recovery command.", 409)
    # Network traffic is kept outside the admission lock.
    if not enable:
        try:
            check_upstream(app)
        except AuthError:
            activity(actor, "frontend.maintenance.restore_local" if local else "frontend.maintenance.restore", app,
                     "FAILED", {"reason_code": "upstream_unavailable"}, target_type="frontend")
            raise
    with transaction.atomic():
        record = state(app, lock=True)
        if enable and record.mode == Mode.LIVE:
            _set_mode(record, Mode.DRAINING, actor=actor, action="frontend.maintenance.request")
        elif not enable and record.mode != Mode.LIVE:
            if app == App.ADMIN and not local:
                raise AuthError("Restore Admin access with the local recovery command.", 409)
            _set_mode(record, Mode.LIVE, actor=actor, action="frontend.maintenance.restore_local" if local else
                      "frontend.maintenance.cancel" if record.mode == Mode.DRAINING else "frontend.maintenance.restore")
    return owner_data(record)


def finish_drains():
    for app in FrontendMaintenance.objects.filter(mode=Mode.DRAINING).values_list("app", flat=True):
        with transaction.atomic():
            record = state(app, lock=True)
            now = timezone.now()
            if (record.mode == Mode.DRAINING and now >= record.requested_at + timedelta(seconds=5)
                    and protected_count(record, now) == 0):
                _set_mode(record, Mode.MAINTENANCE, actor=None, action="frontend.maintenance.started")
