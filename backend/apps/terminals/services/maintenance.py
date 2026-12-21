"""A reversible trading pause, independent of device credential revocation."""
import json
import time

from django.conf import settings
from apps.accounts.security.errors import AuthError
from apps.accounts.security.state import get_redis_client
from apps.terminals.models import Terminal
from apps.terminals.security.state import session_key


def require_customer_access(terminal):
    if Terminal.objects.filter(pk=terminal.pk, maintenance_enabled=True).exists():
        raise AuthError("This Kiosk is temporarily closed for maintenance. Please choose another Kiosk.", 409)
    blocker = service_action_blocker()
    if blocker:
        raise AuthError(blocker, 409)


def service_action_blocker():
    # Service claims lock all Terminal rows before persisting RUNNING. Session,
    # checkout and collection writers check this while holding their Terminal
    # lock; an unresolved host command must not admit a new customer.
    from apps.observability.models import ServiceActionJob
    if ServiceActionJob.objects.filter(service="kiosk", action__in=["stop", "restart"],
                                       status__in=["RUNNING", "UNKNOWN"]).exists():
        return "This Kiosk is temporarily unavailable while a service operation is being confirmed."
    return None


def live_session(terminal, *, include_pickup=True):
    """True/False, or None if live activity cannot safely be determined."""
    try:
        if include_pickup:
            from apps.orders.services.pickup_services import active_pickup
            if active_pickup(terminal):
                return True
        raw = get_redis_client().get(session_key(terminal.pk))
        return session_is_live(terminal, raw, time.time())
    except Exception:
        return None


def session_is_live(terminal, raw, now):
    if not raw:
        return False
    state = json.loads(raw)
    if state.get("credential_hash") != terminal.device_credential_hash:
        return False
    if state.get("payment_deadline"):
        return now < min(state["payment_deadline"], state["payment_limit"],
                         state.get("payment_answer_by", state["payment_limit"]))
    return (now - state["started_at"] < settings.TERMINAL_MAX_SECONDS
            and now - state["last_activity_at"] < settings.TERMINAL_IDLE_SECONDS)
