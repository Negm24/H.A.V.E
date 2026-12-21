import json
from datetime import timedelta
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import MagicMock, patch
from uuid import uuid4

from asgiref.sync import sync_to_async
from asgiref.testing import ApplicationCommunicator
from django.db import transaction
from django.http import HttpResponse
from django.test import RequestFactory, SimpleTestCase, TransactionTestCase, override_settings
from django.utils import timezone

from apps.accounts.services.owner_services.registration import create_owner_account
from apps.observability import host_signals, services
from apps.observability.host_socket import SOCKET_PATH
from apps.observability.middleware import TelemetryMiddleware
from apps.observability.models import HostState, ServiceActionJob
from config.asgi import application
from config import responsiveness

TOKEN = "fake-private-test-token-" + "a" * 32


class ResponsivenessTests(SimpleTestCase):
    def test_success_refreshes_the_window_and_idle_performs_a_probe(self):
        with TemporaryDirectory() as directory, patch.object(responsiveness, "EVIDENCE", Path(directory) / "evidence"):
            probe = MagicMock()
            probe.return_value.__enter__.return_value.status = 200
            middleware = TelemetryMiddleware(lambda request: HttpResponse(status=204))
            with patch("apps.observability.middleware.enqueue_metric"):
                middleware(RequestFactory().get("/api/v1/hub/orders/"))
            stamp = responsiveness.EVIDENCE.stat().st_mtime
            responsiveness.check(now=lambda: stamp + 9.99, open_url=probe)
            probe.assert_not_called()
            responsiveness.check(now=lambda: stamp + 10, open_url=probe)
            probe.assert_called_once()
            responsiveness.check(open_url=probe)
            probe.assert_called_once()
            failed = TelemetryMiddleware(lambda request: HttpResponse(status=503))
            with patch("apps.observability.middleware.enqueue_metric"), patch("apps.observability.middleware.enqueue_incident"):
                stamp = responsiveness.EVIDENCE.stat().st_mtime
                failed(RequestFactory().get("/api/v1/hub/orders/"))
                self.assertEqual(responsiveness.EVIDENCE.stat().st_mtime, stamp)


@override_settings(HOST_AGENT_TOKEN=TOKEN, PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class HostSocketTests(TransactionTestCase):
    def setUp(self):
        prefix = f"have:test:host-socket:{uuid4()}:"
        self.redis_override = self.settings(AUTH_REDIS_PREFIX=prefix)
        self.redis_override.enable()
        self.addCleanup(self.redis_override.disable)
        self.addCleanup(host_signals.get_redis_client().delete, prefix + "observability:live-viewers")
        self.owner = create_owner_account(first_name="Socket", last_name="Owner", phone_number="01112345678",
            email="socket-owner@example.test", password="Orchid-River-Sample-4826!")
        HostState.objects.create(payload={"containers": [
            {"service": name, "state": "running", "health": "healthy"} for name in ("advisor", "hub")
        ]})

    async def socket(self, token=TOKEN, extra=()):
        socket = ApplicationCommunicator(application, {
            "type": "websocket", "path": SOCKET_PATH, "query_string": b"",
            "headers": [(b"authorization", f"Bearer {token}".encode()), *extra],
        })
        await socket.send_input({"type": "websocket.connect"})
        return socket

    async def message(self, socket):
        frame = await socket.receive_output(timeout=8)
        return json.loads(frame["text"])

    async def operation(self, socket, op, body):
        await socket.send_input({"type": "websocket.receive", "text": json.dumps({"id": 1, "op": op, "body": body})})
        reply = await self.message(socket)
        self.assertEqual((reply["id"], reply["ok"]), (1, True))
        return reply["body"]

    async def disconnect(self, socket):
        await socket.send_input({"type": "websocket.disconnect", "code": 1000})
        await socket.wait()

    def queue(self, service, action):
        check = services.preview(service, action)
        return services.create_job(actor=self.owner, service=service, action=action,
            action_id=uuid4(), preview_revision=check["preview_revision"])

    async def test_socket_rejects_wrong_bearer_and_browser_origin(self):
        for token, extra in (("wrong", ()), (TOKEN, ((b"origin", b"http://localhost"),))):
            socket = await self.socket(token, extra)
            self.assertEqual((await socket.receive_output())["type"], "websocket.close")
            await socket.wait()

    async def test_viewer_transitions_and_committed_jobs_are_pushed_independently(self):
        socket = await self.socket()
        try:
            self.assertEqual((await socket.receive_output())["type"], "websocket.accept")
            self.assertEqual(await self.message(socket), {"event": "ready", "interval_ms": 30000})
            first, second = uuid4(), uuid4()
            viewer = sync_to_async(host_signals.update_viewer)
            for id in (first, second):
                await viewer(self.owner.pk, id, "open")
                self.assertEqual(await self.message(socket), {"event": "sampling", "interval_ms": 2500, "fresh": True})
            await viewer(self.owner.pk, first, "close")
            self.assertTrue(await socket.receive_nothing(timeout=.1))
            await viewer(self.owner.pk, second, "close")
            self.assertEqual(await self.message(socket), {"event": "sampling", "interval_ms": 30000, "fresh": False})

            @sync_to_async
            def rolled_back_job():
                with transaction.atomic():
                    self.queue("advisor", "restart")
                    transaction.set_rollback(True)
            await rolled_back_job()
            self.assertTrue(await socket.receive_nothing(timeout=.1))
            job = await sync_to_async(self.queue)("advisor", "restart")
            self.assertEqual(await self.message(socket), {"event": "jobs"})
            result = await self.operation(socket, "claim", {})
            self.assertEqual(result["job"]["id"], str(job.pk))
        finally:
            await self.disconnect(socket)

        # A job saved with no listener is obtained through a reconnect claim.
        missed = await sync_to_async(self.queue)("hub", "stop")
        socket = await self.socket()
        try:
            self.assertEqual((await socket.receive_output())["type"], "websocket.accept")
            self.assertEqual((await self.message(socket))["event"], "ready")
            result = await self.operation(socket, "claim", {})
            self.assertEqual(result["job"]["id"], str(missed.pk))
            self.assertEqual([row["id"] for row in result["unresolved"]], [str(job.pk)])
            result = await self.operation(socket, "claim", {})
            self.assertIsNone(result["job"])
            report = {"job_id": str(job.pk), "status": "SUCCEEDED", "result_code": "confirmed"}
            first = await self.operation(socket, "result", report)
            again = await self.operation(socket, "result", report)
            self.assertEqual(first, again)
            self.assertEqual(await ServiceActionJob.objects.filter(pk=job.pk, status="SUCCEEDED").acount(), 1)
        finally:
            await self.disconnect(socket)
