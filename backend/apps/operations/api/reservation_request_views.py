from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.response import Response

from apps.orders.api.serializers.reservation_requests import (
    OwnerReservationOfferSerializer, ReservationDecisionSerializer, ReservationQueueQuerySerializer, ReservationQueueSerializer,
)
from apps.orders.models import ReservationRequest
from apps.orders.services.reservation_requests import actionable_requests, decide, owner_details

from .views import OwnerView


TAG = "Owner · Orders"
PAGE_SIZE = 25


class ReservationQueueView(OwnerView):
    @extend_schema(tags=[TAG], operation_id="owner_reservation_requests_list",
                   parameters=[ReservationQueueQuerySerializer], responses=ReservationQueueSerializer)
    def get(self, request):
        form = ReservationQueueQuerySerializer(data=request.query_params)
        form.is_valid(raise_exception=True)
        page = form.validated_data["page"]
        now = timezone.now()
        start = (page - 1) * PAGE_SIZE
        items = []
        total = 0
        for row, mode in actionable_requests(now):
            if start <= total < start + PAGE_SIZE:
                order = row.order
                items.append({"id": row.pk, "order_id": order.pk, "order_number": order.order_number,
                    "customer_name": order.customer.user.get_full_name(), "kiosk": order.terminal.display_name,
                    "mode": mode,
                    "created_at": row.created_at})
            total += 1
        return Response(ReservationQueueSerializer({"items": items, "total": total, "page": page, "page_size": PAGE_SIZE}).data)


class ReservationDecisionView(OwnerView):
    @extend_schema(tags=[TAG], responses=OwnerReservationOfferSerializer)
    def get(self, request, pk):
        row = get_object_or_404(ReservationRequest, pk=pk)
        return Response(OwnerReservationOfferSerializer(owner_details(row, timezone.now())).data)

    @extend_schema(tags=[TAG], request=ReservationDecisionSerializer, responses=OwnerReservationOfferSerializer)
    def post(self, request, pk):
        form = ReservationDecisionSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        row, changed = decide(pk, request.user, **form.validated_data)
        data = owner_details(row, timezone.now())
        return Response(OwnerReservationOfferSerializer({**data, "changed": changed}).data)
