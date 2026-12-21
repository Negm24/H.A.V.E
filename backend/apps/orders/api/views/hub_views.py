from drf_spectacular.utils import extend_schema
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.api.views.shared_views import ERRORS
from apps.accounts.security.authentication import HubAuthentication
from apps.accounts.security.errors import AuthError
from apps.carts.api.serializers.cart_serializers import CartOutputSerializer
from apps.orders.api.serializers.order_serializers import (
    CheckoutInputSerializer, CheckoutOutputSerializer, OrderOutputSerializer,
    ReorderInputSerializer, CollectionTerminalOutputSerializer, ResumeCheckoutInputSerializer, OrderSummaryOutputSerializer, CheckoutErrorOutputSerializer,
    HubOrderHistoryQuerySerializer, HubOrderHistoryOutputSerializer,
)
from apps.orders.models import Order
from apps.orders.api.serializers.reservation_requests import HubReservationOfferSerializer, ReservationSubmissionSerializer
from apps.orders.services import reservation_requests
from apps.orders.services.summary_services import order_history
from .shared_views import HUB, OrderViewBase, CheckoutView, OrdersView, OrderDetailView, OrderCancelView, OrderReorderView, OrderResumeView, OrderSummaryView


class HubOrderView(OrderViewBase):
    authentication_classes = [HubAuthentication]
    permission_classes = [IsAuthenticated]
    terminal_flow = False


class CollectionTerminalsView(HubOrderView):
    @extend_schema(tags=[HUB], responses={200: CollectionTerminalOutputSerializer(many=True), **ERRORS})
    def get(self, request):
        from apps.terminals.services.discovery_services import collection_terminals
        return Response(collection_terminals(request.user.pk))


class HubOrderSummaryView(OrderSummaryView, HubOrderView):
    @extend_schema(tags=[HUB], responses={200: OrderSummaryOutputSerializer, **ERRORS})
    def get(self, request):
        return super().get(request)


class HubOrderResumeView(OrderResumeView, HubOrderView):
    @extend_schema(tags=[HUB], request=ResumeCheckoutInputSerializer, responses={200: CheckoutOutputSerializer, **ERRORS})
    def post(self, request, order_id):
        return super().post(request, order_id)


class HubCheckoutView(CheckoutView, HubOrderView):
    @extend_schema(tags=[HUB], request=CheckoutInputSerializer, responses={200: CheckoutOutputSerializer, 409: CheckoutErrorOutputSerializer, **ERRORS})
    def post(self, request):
        return super().post(request)


class HubOrdersView(OrdersView, HubOrderView):
    @extend_schema(tags=[HUB], responses={200: OrderOutputSerializer(many=True), **ERRORS})
    def get(self, request):
        return super().get(request)


class HubOrderHistoryView(HubOrderView):
    @extend_schema(tags=[HUB], parameters=[HubOrderHistoryQuerySerializer],
                   responses={200: HubOrderHistoryOutputSerializer, **ERRORS})
    def get(self, request):
        from apps.observability.frontend_maintenance import App, Mode, MAINTENANCE_MESSAGE, hub_flows, state

        form = HubOrderHistoryQuerySerializer(data=request.query_params)
        form.is_valid(raise_exception=True)
        rows = Order.objects.filter(customer_id=request.user.pk)
        maintenance = state(App.HUB)
        if maintenance.mode == Mode.DRAINING:
            rows = rows.filter(pk__in=hub_flows(maintenance, timezone.now()).values("pk"))
        if maintenance.mode == Mode.MAINTENANCE or maintenance.mode == Mode.DRAINING and not rows.exists():
            return Response({"detail": MAINTENANCE_MESSAGE, "code": "frontend_maintenance"}, status=503,
                            headers={"Retry-After": "15"})
        return Response(HubOrderHistoryOutputSerializer(order_history(rows, **form.validated_data)).data)


class HubOrderDetailView(OrderDetailView, HubOrderView):
    @extend_schema(tags=[HUB], responses={200: OrderOutputSerializer, **ERRORS})
    def get(self, request, order_id):
        return super().get(request, order_id)


class HubReservationRequestView(HubOrderView):
    def order(self, request, order_id):
        from apps.observability.frontend_maintenance import App, Mode, MAINTENANCE_MESSAGE, state
        order = self.owned(request, order_id)
        if state(App.HUB).mode != Mode.LIVE:
            raise AuthError(MAINTENANCE_MESSAGE, 503, retry_after=15)
        if not order.collection_reserved_until:
            raise AuthError("This order does not support reservation requests.", 409)
        return order

    @extend_schema(tags=[HUB], responses={200: HubReservationOfferSerializer, **ERRORS})
    def get(self, request, order_id):
        data = reservation_requests.hub_details(self.order(request, order_id), alternatives=True)
        return Response(HubReservationOfferSerializer(data).data)

    @extend_schema(tags=[HUB], request=ReservationSubmissionSerializer, responses={200: HubReservationOfferSerializer, **ERRORS})
    def post(self, request, order_id):
        self.order(request, order_id)
        form = ReservationSubmissionSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        order = reservation_requests.submit(order_id=order_id, customer_id=request.user.pk, **form.validated_data)
        return Response(HubReservationOfferSerializer(reservation_requests.hub_details(order, alternatives=True)).data)


class HubOrderCancelView(OrderCancelView, HubOrderView):
    @extend_schema(tags=[HUB], request=None, responses={200: OrderOutputSerializer, **ERRORS})
    def post(self, request, order_id):
        return super().post(request, order_id)


class HubOrderReorderView(OrderReorderView, HubOrderView):
    @extend_schema(tags=[HUB], request=ReorderInputSerializer, responses={200: CartOutputSerializer, **ERRORS})
    def post(self, request, order_id):
        return super().post(request, order_id)
