"""Private ASGI transport for the Windows host agent."""
import asyncio
import json
import logging
from uuid import UUID

from asgiref.sync import sync_to_async
from django.conf import settings
from django.db import close_old_connections
from psycopg import AsyncConnection

from apps.accounts.security.errors import AuthError
from . import services
from .host_signals import CHANNEL, agent_authorized, viewers_active
from .models import ServiceActionJob

logger = logging.getLogger(__name__)
SOCKET_PATH = "/internal/host-agent/socket/"


def dispatch(message):
    if set(message) != {"id", "op", "body"} or isinstance(message["id"], bool) or not isinstance(message["id"], int):
        raise AuthError("Invalid host message.", 400)
    op, body = message["op"], message["body"]
    if op == "heartbeat":
        return services.accept_heartbeat(body)
    if op == "claim":
        return services.agent_claim(body)
    if op == "result" and isinstance(body, dict) and set(body) == {"job_id", "status", "result_code"}:
        try:
            job_id = UUID(str(body["job_id"]))
        except ValueError:
            raise AuthError("Invalid action reference.", 400) from None
        try:
            return services.job_data(services.finish_job(job_id, status=body["status"], result_code=body["result_code"]))
        except ServiceActionJob.DoesNotExist:
            raise AuthError("Action not found.", 404) from None
    raise AuthError("Invalid host operation.", 400)


@sync_to_async
def run_operation(message):
    close_old_connections()
    try:
        return dispatch(message)
    finally:
        close_old_connections()


async def host_socket(scope, receive, send):
    headers = dict(scope["headers"])
    if (await receive()).get("type") != "websocket.connect":
        return
    if (scope["path"] != SOCKET_PATH or scope.get("query_string")
            or b"origin" in headers or not agent_authorized(headers.get(b"authorization", b"").decode("latin1"))):
        await send({"type": "websocket.close", "code": 1008})
        return

    lock = asyncio.Lock()
    db = settings.DATABASES["default"]

    async def emit(message):
        async with lock:
            await send({"type": "websocket.send", "text": json.dumps(message)})

    async def receive_operations():
        while True:
            frame = await receive()
            if frame["type"] == "websocket.disconnect":
                return
            raw = frame.get("text")
            if not raw or len(raw) > 131072:
                raise ValueError("Invalid host frame")
            message = json.loads(raw)
            if not isinstance(message, dict):
                raise ValueError("Invalid host frame")
            try:
                result = await run_operation(message)
            except AuthError:
                await emit({"id": message.get("id"), "ok": False})
            else:
                await emit({"id": message["id"], "ok": True, "body": result})

    accepted = False
    try:
        async with await AsyncConnection.connect(dbname=db["NAME"], user=db["USER"], password=db["PASSWORD"],
                host=db["HOST"], port=db["PORT"], autocommit=True, connect_timeout=3) as listener:
            await listener.execute(f"LISTEN {CHANNEL}")
            active = await sync_to_async(viewers_active, thread_sensitive=False)()
            await send({"type": "websocket.accept"})
            accepted = True
            await emit({"event": "ready", "interval_ms": 2500 if active else 30000})

            async def relay_signals():
                nonlocal active
                while True:
                    async for event in listener.notifies(timeout=5):
                        if event.payload == "jobs":
                            await emit({"event": "jobs"})
                        elif event.payload in ("sample", "viewers"):
                            current = await sync_to_async(viewers_active, thread_sensitive=False)()
                            if active != current or event.payload == "sample":
                                active = current
                                await emit({"event": "sampling", "interval_ms": 2500 if active else 30000,
                                            "fresh": active and event.payload == "sample"})
                    if active and not await sync_to_async(viewers_active, thread_sensitive=False)():
                        active = False
                        await emit({"event": "sampling", "interval_ms": 30000, "fresh": False})

            tasks = {asyncio.create_task(receive_operations()), asyncio.create_task(relay_signals())}
            try:
                done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                for task in done:
                    task.result()
            finally:
                for task in tasks:
                    task.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)
    except (OSError, ValueError):
        await send({"type": "websocket.close", "code": 1008 if accepted else 1011})
    except Exception:
        logger.warning("Host-agent connection ended; retrying on reconnect.")
        await send({"type": "websocket.close", "code": 1011})
