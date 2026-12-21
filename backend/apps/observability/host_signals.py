"""PostgreSQL signals wake connected agents; the database remains the job queue."""
import hashlib
import secrets

from django.conf import settings
from django.db import connection
from django.utils.crypto import salted_hmac
from django.utils import timezone

from apps.accounts.security.state import auth_key, get_redis_client

CHANNEL = "autopharm_host_agent"
VIEWER_LEASE_SECONDS = 20


def agent_authorized(header):
    expected = getattr(settings, "HOST_AGENT_TOKEN", "")
    return len(expected) >= 32 and header.startswith("Bearer ") and len(header) <= 512 and secrets.compare_digest(
        hashlib.sha256(header[7:].encode()).digest(), hashlib.sha256(expected.encode()).digest())


def notify(event):
    # A job and its wake-up commit together. Reconnecting listeners drain the
    # durable queue, so delivery to a disconnected socket is unnecessary.
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_notify(%s, %s)", [CHANNEL, event])


def update_viewer(owner_id, viewer_id, action, *, session_deadline=None):
    client = get_redis_client()
    key = auth_key("observability:live-viewers")
    member = salted_hmac("observability.viewer", f"{owner_id}:{viewer_id}", algorithm="sha256").hexdigest()
    now = timezone.now().timestamp()
    expiry = now + VIEWER_LEASE_SECONDS
    if session_deadline is not None:
        expiry = min(expiry, session_deadline)
    with client.pipeline() as pipe:
        pipe.zremrangebyscore(key, "-inf", now)
        if action == "close":
            pipe.zrem(key, member)
        else:
            pipe.zadd(key, {member: expiry})
            pipe.expire(key, VIEWER_LEASE_SECONDS)
        results = pipe.execute()
    if action == "open" or results[1]:
        notify("sample" if action != "close" else "viewers")


def viewers_active():
    try:
        return bool(get_redis_client().zcount(auth_key("observability:live-viewers"),
                    f"({timezone.now().timestamp()}", "+inf"))
    except Exception:
        return False
