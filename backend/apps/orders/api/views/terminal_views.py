from django.utils import timezone
from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework.response import Response

from apps.accounts.api.views.shared_views import CustomerSessionView, ERRORS
from apps.carts.api.serializers.cart_serializers import CartOutputSerializer
from apps.orders.api.serializers.order_serializers import (
    CheckoutInputSerializer, CheckoutOutputSerializer, OrderOutputSerializer, ReorderInputSerializer,
    ResumeCheckoutInputSerializer, TerminalOrderSummaryOutputSerializer, CheckoutErrorOutputSerializer,
    TerminalOrderHistoryQuerySerializer, TerminalOrderHistoryOutputSerializer,
    CollectionQuoteSerializer, CollectionConfirmSerializer,
)
from apps.accounts.security.errors import AuthError
from apps.accounts.models import User
from apps.orders.models import Order
from apps.orders.services.collection_services import confirm_locked, lock_machines, quote_locked
from apps.orders.services.order_services import fulfil_order
from apps.orders.services.summary_services import terminal_order_history
from apps.payments.models import PaymentTransaction
from apps.payments.security.return_authorization import cookie_name, return_payment, live_terminal_session
from apps.terminals.services.session_services import session_user
from apps.payments.services.payment_services import reconcile
from apps.terminals.security.authentication import TerminalSessionAuthentication
from apps.terminals.security.permissions import HasTerminalAccess
from .shared_views import TERMINAL, _data, OrderViewBase, CheckoutView, OrdersView, OrderDetailView, OrderCancelView, OrderReorderView, OrderResumeView, OrderSummaryView
from apps.orders.api.serializers.order_serializers import PaymentSessionContinuationOutputSerializer
from apps.accounts.api.serializers.customer_serializers import CustomerIdentityOutputSerializer
from apps.payments.services.session_return_services import finish_return, can_continue


class TerminalOrderView(OrderViewBase):
    authentication_classes = [TerminalSessionAuthentication]
    permission_classes = [HasTerminalAccess]
    terminal_flow = True


class TerminalOrdersView(OrdersView, TerminalOrderView):
    @extend_schema(tags=[TERMINAL], responses={200: OrderOutputSerializer(many=True), **ERRORS})
    def get(self, request):
        return super().get(request)


class TerminalOrderSummaryView(OrderSummaryView, TerminalOrderView):
    @extend_schema(tags=[TERMINAL], responses={200: TerminalOrderSummaryOutputSerializer, **ERRORS})
    def get(self, request):
        return super().get(request)


class TerminalOrderHistoryView(TerminalOrderView):
    @extend_schema(tags=[TERMINAL], parameters=[TerminalOrderHistoryQuerySerializer],
                   responses={200: TerminalOrderHistoryOutputSerializer, **ERRORS})
    def get(self, request):
        if not request.user.is_authenticated:
            raise AuthError("Sign in to view Order History.", 401)
        form = TerminalOrderHistoryQuerySerializer(data=request.query_params)
        form.is_valid(raise_exception=True)
        result = terminal_order_history(request.user.pk, request.auth["terminal"], **form.validated_data)
        response = Response(TerminalOrderHistoryOutputSerializer(result).data)
        response["Cache-Control"] = "no-store"
        return response


class TerminalOrderResumeView(OrderResumeView, TerminalOrderView):
    @extend_schema(tags=[TERMINAL], request=ResumeCheckoutInputSerializer, responses={200: CheckoutOutputSerializer, **ERRORS})
    def post(self, request, order_id):
        return super().post(request, order_id)


class TerminalCheckoutView(CheckoutView, TerminalOrderView):
    authentication_classes = [TerminalSessionAuthentication]
    permission_classes = [HasTerminalAccess]
    terminal_flow = True

    @extend_schema(tags=[TERMINAL], request=CheckoutInputSerializer, responses={200: CheckoutOutputSerializer, 409: CheckoutErrorOutputSerializer, **ERRORS})
    def post(self, request):
        return super().post(request)


class TerminalOrderDetailView(OrderDetailView, TerminalOrderView):
    @extend_schema(tags=[TERMINAL], responses={200: OrderOutputSerializer, **ERRORS})
    def get(self, request, order_id):
        return super().get(request, order_id)


class TerminalOrderCancelView(OrderCancelView, TerminalOrderView):
    @extend_schema(tags=[TERMINAL], request=None, responses={200: OrderOutputSerializer, **ERRORS})
    def post(self, request, order_id):
        return super().post(request, order_id)


class TerminalOrderReorderView(OrderReorderView, TerminalOrderView):
    @extend_schema(tags=[TERMINAL], request=ReorderInputSerializer, responses={200: CartOutputSerializer, **ERRORS})
    def post(self, request, order_id):
        return super().post(request, order_id)


class TerminalOrderCollectView(TerminalOrderView):
    def _flexible(self, request, order, quote=None):
        from apps.observability.frontend_maintenance import guard_kiosk_continuation
        from apps.terminals.services.maintenance import require_customer_access
        with transaction.atomic():
            User.objects.select_for_update().get(pk=request.user.pk)
            order = Order.objects.select_for_update().get(pk=order.pk)
            terminal = lock_machines(order, request.auth["terminal"])
            guard_kiosk_continuation(lock=True)
            require_customer_access(terminal)
            session_id = request.auth["state"]["session_id"]
            state = live_terminal_session(terminal, session_id, request.user.pk)
            if not state or session_user(state).pk != request.user.pk:
                raise AuthError("The Terminal session ended. Sign in again.", 401)
            scope = str(session_id)
            return quote_locked(order, terminal, scope) if quote is None else confirm_locked(order, terminal, scope, quote)

    @extend_schema(tags=[TERMINAL], responses={200: CollectionQuoteSerializer, **ERRORS})
    def get(self, request, order_id):
        order = self.owned(request, order_id)
        if not order.collection_reserved_until:
            raise AuthError("This order uses its original collection kiosk.", 409)
        response = Response(CollectionQuoteSerializer(self._flexible(request, order)).data)
        response["Cache-Control"] = "no-store"
        return response

    @extend_schema(tags=[TERMINAL], request=CollectionConfirmSerializer, responses={200: OrderOutputSerializer, **ERRORS})
    def post(self, request, order_id):
        order = self.owned(request, order_id)
        if order.collection_reserved_until:
            form = CollectionConfirmSerializer(data=request.data)
            form.is_valid(raise_exception=True)
            if "quote" not in form.validated_data:
                raise AuthError("Check the packs available here before collecting.", 409)
            order = self._flexible(request, order, form.validated_data["quote"])
        else:
            order = fulfil_order(order.pk, terminal=request.auth["terminal"])
        return Response(_data(order, request.auth["terminal"]))


class TerminalPaymentResultView(CustomerSessionView):
    authentication_classes = [TerminalSessionAuthentication]
    terminal_session_required = False
    permission_classes = [HasTerminalAccess]

    @extend_schema(tags=[TERMINAL], responses={200: OrderOutputSerializer, **ERRORS},
        description="Device credentials plus the checkout's HttpOnly result cookie only. Does not restore customer login.")
    def get(self, request, order_id):
        payment = return_payment(request, order_id, request.auth["terminal"])
        if payment.status not in ("SUCCEEDED", "FAILED") and payment.next_attempt_at <= timezone.now():
            reconcile(payment.pk)
        payment.order.refresh_from_db()
        data = _data(payment.order)
        # Return only the specific receipt; never customer/profile/session credentials.
        data["customer_id"] = None
        data["can_continue_session"] = can_continue(payment, request.auth["terminal"])
        return Response(data)


class TerminalPaymentResultEndView(TerminalPaymentResultView):
    http_method_names = ["post", "options"]

    @extend_schema(tags=[TERMINAL], request=None, responses={204: None, **ERRORS})
    def post(self, request, order_id):
        finish_return(request, order_id, request.auth["terminal"])
        response = Response(status=204)
        response.delete_cookie(cookie_name(order_id), path=f"/api/v1/terminals/orders/{order_id}/", samesite="Lax")
        return response


class TerminalPaymentContinueView(TerminalPaymentResultEndView):
    @extend_schema(tags=[TERMINAL], request=None, responses={200: PaymentSessionContinuationOutputSerializer, **ERRORS},
        description="Explicit one-use receipt-cookie/device handoff to the same live session; never revives an expired/replaced session.")
    def post(self, request, order_id):
        data, user = finish_return(request, order_id, request.auth["terminal"], continue_session=True)
        if user:
            data["customer"] = CustomerIdentityOutputSerializer(user).data
        response = Response(data)
        response.delete_cookie(cookie_name(order_id), path=f"/api/v1/terminals/orders/{order_id}/", samesite="Lax")
        return response


class TerminalPaymentResultActivityView(TerminalPaymentResultEndView):
    @extend_schema(tags=[TERMINAL], request=None, responses={204: None, **ERRORS},
        description="Explicit receipt-screen interaction only. Polling does not renew this private result scope.")
    def post(self, request, order_id):
        payment = return_payment(request, order_id, request.auth["terminal"])
        PaymentTransaction.objects.filter(pk=payment.pk).update(return_started_at=timezone.now())
        return Response(status=204)
