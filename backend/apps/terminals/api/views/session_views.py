import json
import time

from drf_spectacular.utils import extend_schema, OpenApiResponse
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.response import Response

from config import openapi
from apps.accounts.api.views.shared_views import CustomerSessionView, ERRORS
from apps.accounts.models import User
from apps.accounts.security.errors import AuthError
from apps.accounts.services.customer_services.login import authenticate_customer
from apps.orders.models import Order
from apps.terminals.api.serializers.session_serializers import TerminalPaymentSessionInputSerializer, TerminalSessionOutputSerializer
from apps.terminals.security.authentication import TerminalSessionAuthentication
from apps.terminals.security.permissions import HasTerminalAccess
from apps.terminals.security.state import execute_transition
from apps.terminals.services.session_services import operate, session_response, session_user
from apps.payments.security.return_authorization import revoke_terminal_results
from apps.terminals.models import Terminal


class TerminalStartView(CustomerSessionView):
    authentication_classes = [TerminalSessionAuthentication]
    permission_classes = [HasTerminalAccess]
    terminal_session_required = False

    @extend_schema(tags=[openapi.TERMINAL_GUEST_SESSION], request=None, responses={201: TerminalSessionOutputSerializer, **ERRORS},
                   summary="Start guest session; replace any previous session on this device")
    def post(self, request):
        # Serialize new-visitor replacement against first/reissued payment
        # result tickets. Never acquire an Order lock from this direction.
        with transaction.atomic():
            terminal = Terminal.objects.select_for_update().get(pk=request.auth["terminal"].pk)
            revoke_terminal_results(terminal)
            state, token = operate(terminal, "start")
        return Response(session_response(state, token), status=201)


class TerminalActivityView(CustomerSessionView):
    authentication_classes = [TerminalSessionAuthentication]
    permission_classes = [HasTerminalAccess]

    @extend_schema(tags=[openapi.TERMINAL_GUEST_SESSION], request=None, responses={200: TerminalSessionOutputSerializer, **ERRORS},
                   summary="Record explicit user activity (never background polling)")
    def post(self, request):
        state, _ = operate(request.auth["terminal"], "activity", request.auth["raw_token"])
        return Response(session_response(state))


class TerminalEndView(CustomerSessionView):
    authentication_classes = [TerminalSessionAuthentication]
    permission_classes = [HasTerminalAccess]

    @extend_schema(tags=[openapi.TERMINAL_GUEST_SESSION], request=None,
                   responses={204: OpenApiResponse(description="Session ended."), **ERRORS},
                   summary="End the guest session (start over / sign out)")
    def post(self, request):
        with transaction.atomic():
            terminal = Terminal.objects.select_for_update().get(pk=request.auth["terminal"].pk)
            operate(terminal, "end", request.auth["raw_token"])
            revoke_terminal_results(terminal)
        return Response(status=204)


class TerminalPaymentSessionView(CustomerSessionView):
    authentication_classes = [TerminalSessionAuthentication]
    permission_classes = [HasTerminalAccess]

    @extend_schema(tags=[openapi.TERMINAL_GUEST_SESSION], request=TerminalPaymentSessionInputSerializer,
                   responses={200: TerminalSessionOutputSerializer, **ERRORS})
    def post(self, request):
        serializer = TerminalPaymentSessionInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        mode = data.get("action", "open")
        if mode not in ("open", "warning", "answer", "extend", "exit"):
            raise AuthError("Invalid payment action.", 400)
        verify_pin = mode == "extend" and request.user.is_authenticated
        with transaction.atomic():
            if verify_pin:
                # Match the worker's User -> Order -> Terminal lock order.
                User.objects.select_for_update().get(pk=request.user.pk)
            order = get_object_or_404(Order.objects.select_for_update(), pk=data["order_id"])
            terminal = Terminal.objects.select_for_update().get(pk=request.auth["terminal"].pk)
            from apps.observability.frontend_maintenance import guard_kiosk_continuation
            guard_kiosk_continuation(lock=True)
            state, _ = operate(terminal, "read", request.auth["raw_token"])
            capture = order.payments.filter(operation="CAPTURE").first()
            bound = (capture.return_terminal_session_id if capture else None) or order.terminal_session_id
            if (order.terminal_id != terminal.pk or str(bound) != state["session_id"]
                    or order.customer_id != state["user_id"]):
                raise AuthError("Payment belongs to another session.", 403)
            if mode == "open" and (order.status != "PENDING" or order.expires_at.timestamp() <= time.time()):
                raise AuthError("Checkout is no longer available.", 409)
            if mode != "open" and state.get("payment_order") != str(order.pk):
                raise AuthError("Checkout is not open in this session.", 409)
            if verify_pin:
                customer = session_user(state)
                try:
                    authenticate_customer(phone_number=customer.phone_number, pin=data.get("pin", ""),
                        source=f"payment-extension:{terminal.pk}", terminal_serial=terminal.pk, report_lockout=True)
                except AuthError as error:
                    if error.status != 401:
                        raise
                    raise AuthError("PIN verification failed. Try again before time runs out.", 400)
            modes = dict(open="payment", warning="payment_warning", answer="payment_answer",
                         extend="payment_extend", exit="payment_exit")
            result = execute_transition(terminal, modes[mode], time.time(), request.auth["raw_token"],
                dict(payment_order=str(order.pk), payment_limit=order.expires_at.timestamp(),
                     seconds=300 if request.user.is_authenticated else 180))
            if not result:
                raise AuthError("Payment session ended.", 401)
            state = json.loads(result)
            if mode == "extend":
                result = execute_transition(terminal, "payment_answer", time.time(), request.auth["raw_token"], {})
                state = json.loads(result)
        if mode == "extend" and order.paid_at:
            from apps.payments.services.payment_services import fulfil_paid_terminal
            fulfil_paid_terminal(order.pk)
        return Response(session_response(state))
