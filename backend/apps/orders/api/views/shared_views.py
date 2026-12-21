from django.conf import settings
from datetime import timedelta
from django.http import Http404
from django.utils import timezone
from rest_framework.response import Response

from apps.accounts.api.views.shared_views import CustomerSessionView
from apps.accounts.security.errors import AuthError
from apps.orders.api.serializers.order_serializers import CheckoutInputSerializer, ReorderInputSerializer, ResumeCheckoutInputSerializer
from apps.orders.models import Order
from apps.orders.services.checkout_services import checkout_order, reorder
from apps.orders.services.order_services import order_data
from apps.orders.services.summary_services import terminal_collection_orders
from apps.orders.services.errors import CheckoutConflict
from apps.payments.security.return_authorization import cookie_name
from apps.payments.services.kashier_services import ProviderUnavailable
from apps.payments.services.payment_services import start_checkout, reconcile, cancel_purchase, resume_checkout
from apps.terminals.models import Terminal


HUB = "Hub · Orders"
TERMINAL = "Terminal · Orders"


def _data(order, terminal=None):
    data = order_data(order)
    data["terminal"]["status"] = order.terminal.status
    now = timezone.now()
    if order.status == "PENDING" and order.paid_at and order.collection_required:
        latest = order.pickup_passes.order_by("-created_at").values_list("created_at", flat=True).first()
        if latest and latest + timedelta(seconds=10) > now:
            data["pickup_regenerate_after"] = latest + timedelta(seconds=10)
    data["can_collect"] = bool(terminal and (order.collection_reserved_until or order.terminal_id == terminal.pk)
        and not terminal.is_disabled and not terminal.maintenance_enabled and order.collection_required
        and order.paid_at and order.status == "PENDING" and order.collection_deadline and order.collection_deadline > now
        and terminal_collection_orders(Order.objects.filter(pk=order.pk), now).exists())
    if terminal and order.terminal_id != terminal.pk:
        data["can_resume"] = False
    data["payment_status"] = order.payments.filter(operation="CAPTURE").values_list("status", flat=True).first()
    data["refund_status"] = order.payments.filter(operation="REFUND").values_list("status", flat=True).first()
    return data


class OrderViewBase(CustomerSessionView):
    terminal_flow = False

    def handle_exception(self, exc):
        if isinstance(exc, CheckoutConflict):
            return Response({"detail": exc.detail, "code": exc.code}, status=exc.status)
        return super().handle_exception(exc)

    def context(self, request):
        if self.terminal_flow:
            return request.auth["terminal"], request.auth["raw_token"], request.auth["state"]["session_id"]
        return None, "", None

    def owned(self, request, order_id):
        if not request.user.is_authenticated:
            raise AuthError("Sign in to view Order History.", 401)
        order = Order.objects.select_related("terminal").filter(pk=order_id, customer_id=request.user.pk).first()
        if order is None:
            raise Http404
        return order

    def checkout_owned(self, request, order_id):
        """Guests may recover/cancel only their exact original session purchase."""
        if self.terminal_flow and not request.user.is_authenticated:
            terminal, _, session_id = self.context(request)
            order = Order.objects.select_related("terminal").filter(pk=order_id, customer__isnull=True,
                terminal=terminal, terminal_session_id=session_id).first()
            if order is None:
                raise Http404
            return order
        return self.owned(request, order_id)


class CheckoutView(OrderViewBase):
    input_serializer = CheckoutInputSerializer

    def reserve(self, request, terminal, raw, session_id, data):
        return checkout_order(user=request.user, terminal=terminal, raw_token=raw, session_id=session_id,
            data=data, channel="TERMINAL" if self.terminal_flow else "HUB")

    def post(self, request):
        form = self.input_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        terminal, raw, session_id = self.context(request)
        if not self.terminal_flow:
            terminal = Terminal.objects.filter(pk=data.get("terminal_serial"), is_disabled=False).first()
            if terminal is None:
                raise AuthError("Choose an available collection Terminal first.", 400)
            data["print_requested"] = False
        try:
            order = self.reserve(request, terminal, raw, session_id, data)
        except CheckoutConflict as exc:
            if exc.code != "CHECKOUT_EXISTS":
                raise
            # Principal/machine were checked under the checkout creation lock.
            # Surface the existing snapshot instead of trapping the browser in
            # a generic stock-conflict retry. Resume remains an explicit action.
            order = self.checkout_owned(request, exc.order_id)
            return Response({"order": _data(order, terminal if self.terminal_flow else None), "checkout_url": None})
        if order.paid_at or order.status == "CANCELLED" or order.expires_at <= timezone.now():
            payment = order.payments.filter(operation="CAPTURE").first()
            if payment and not order.paid_at and order.status != "CANCELLED":
                reconcile(payment.pk, force=True)
                order.refresh_from_db()
            return Response({"order": _data(order, terminal if self.terminal_flow else None), "checkout_url": None})
        try:
            payment, ticket = start_checkout(order, simulator_id=data.get("return_simulator_id", ""))
        except ProviderUnavailable as exc:
            if not exc.definitive:
                raise
            order.refresh_from_db()
            return Response({"order": _data(order, terminal if self.terminal_flow else None), "checkout_url": None})
        response = Response({"order": _data(order, terminal if self.terminal_flow else None), "checkout_url": payment.checkout_url})
        if ticket:
            response.set_cookie(cookie_name(order.pk), ticket, max_age=1800, httponly=True, secure=not settings.DEBUG,
                samesite="Lax", path=f"/api/v1/terminals/orders/{order.pk}/")
        return response


class OrderResumeView(OrderViewBase):
    def post(self, request, order_id):
        form = ResumeCheckoutInputSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        terminal, _, session_id = self.context(request)
        order = self.checkout_owned(request, order_id)
        payment, ticket = resume_checkout(order, user_id=request.user.pk if request.user.is_authenticated else None,
            app="TERMINAL" if self.terminal_flow else "HUB", terminal=terminal, session_id=session_id,
            simulator_id=form.validated_data.get("return_simulator_id", ""))
        order.refresh_from_db()
        data = _data(order, terminal)
        response = Response({"order": data, "checkout_url": payment.checkout_url if data["can_resume"] else None})
        if ticket:
            response.set_cookie(cookie_name(order.pk), ticket, max_age=1800, httponly=True, secure=not settings.DEBUG,
                samesite="Lax", path=f"/api/v1/terminals/orders/{order.pk}/")
        return response


class OrderSummaryView(OrderViewBase):
    def get(self, request):
        if not request.user.is_authenticated:
            raise AuthError("Sign in to view Order History.", 401)
        from apps.orders.services.summary_services import collection_summary
        return Response(collection_summary(request.user.pk, terminal=self.context(request)[0]))


class OrdersView(OrderViewBase):
    def get(self, request):
        if not request.user.is_authenticated:
            raise AuthError("Sign in to view Order History.")
        terminal, _, _ = self.context(request)
        rows = Order.objects.filter(customer_id=request.user.pk)
        if not self.terminal_flow:
            from apps.observability.frontend_maintenance import App, Mode, MAINTENANCE_MESSAGE, hub_flows, state
            maintenance = state(App.HUB)
            if maintenance.mode == Mode.DRAINING:
                rows = rows.filter(pk__in=hub_flows(maintenance, timezone.now()).values("pk"))
            if maintenance.mode == Mode.MAINTENANCE or maintenance.mode == Mode.DRAINING and not rows.exists():
                return Response({"detail": MAINTENANCE_MESSAGE, "code": "frontend_maintenance"}, status=503,
                                headers={"Retry-After": "15"})
        return Response([_data(order, terminal) for order in rows.select_related("terminal")[:100]])


class OrderDetailView(OrderViewBase):
    def get(self, request, order_id):
        order = self.checkout_owned(request, order_id)
        if not self.terminal_flow:
            from apps.observability.frontend_maintenance import App, MAINTENANCE_MESSAGE, hub_order_continues, state
            if not hub_order_continues(state(App.HUB), order.pk):
                return Response({"detail": MAINTENANCE_MESSAGE, "code": "frontend_maintenance"}, status=503,
                                headers={"Retry-After": "15"})
        payment = order.payments.filter(operation="CAPTURE").first()
        if payment and payment.status not in ("SUCCEEDED", "FAILED") and payment.next_attempt_at <= timezone.now():
            reconcile(payment.pk)
            order.refresh_from_db()
        return Response(_data(order, self.context(request)[0]))


class OrderCancelView(OrderViewBase):
    def post(self, request, order_id):
        order = self.checkout_owned(request, order_id)
        if not self.terminal_flow:
            from apps.observability.frontend_maintenance import App, MAINTENANCE_MESSAGE, hub_order_continues, state
            if not hub_order_continues(state(App.HUB), order.pk):
                raise AuthError(MAINTENANCE_MESSAGE, 503, retry_after=15)
        if order.status == "COMPLETED":
            raise AuthError("A completed order cannot be cancelled.", 409)
        order = cancel_purchase(order)
        return Response(_data(order, self.context(request)[0]))


class OrderReorderView(OrderViewBase):
    def post(self, request, order_id):
        order = self.owned(request, order_id)
        form = ReorderInputSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        terminal, raw, _ = self.context(request)
        terminal = terminal or order.terminal
        result = reorder(order, user_id=request.user.pk, terminal=terminal, raw_token=raw,
                         expected_version=form.validated_data["cart_version"], replace_existing=form.validated_data["replace_existing"])
        return Response(result)
