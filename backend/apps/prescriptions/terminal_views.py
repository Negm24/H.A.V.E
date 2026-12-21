from django.db.models import Exists, F, OuterRef, Subquery
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_post_parameters
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.security.challenges import enforce_limit
from apps.accounts.security.errors import AuthError
from apps.orders.api.serializers.order_serializers import CheckoutOutputSerializer, ResumeCheckoutInputSerializer
from apps.orders.api.views.shared_views import CheckoutView
from apps.orders.api.views.terminal_views import TerminalOrderView
from apps.orders.models import Order
from apps.orders.services.order_services import reserve_order
from apps.orders.services.summary_services import terminal_collection_orders
from apps.payments.services import kashier_services
from apps.terminals.security.permissions import HasTerminalAccess
from .customer_services import claim, customer_data, remaining_allowance, require_customer
from .customer_views import (
    CustomerPrescriptionOutput, PrescriptionSelectionLine, UnclaimedPrescriptionOutput,
    PrescriptionDoctorIdentity, PrescriptionClinicIdentity, selection_items,
)
from .models import Prescription


class TerminalPrescriptionSummary(UnclaimedPrescriptionOutput):
    status = serializers.ChoiceField(choices=["ACTIVE", "EXPIRED", "REVOKED", "FULFILLED"])
    doctor = PrescriptionDoctorIdentity()
    clinic = PrescriptionClinicIdentity()
    awaiting_collection = serializers.BooleanField()
    collection_order_id = serializers.UUIDField(allow_null=True)
    collection_here = serializers.BooleanField()


class TerminalPrescriptionList(serializers.Serializer):
    prescriptions = TerminalPrescriptionSummary(many=True)
    unclaimed = UnclaimedPrescriptionOutput(many=True)


class TerminalPrescriptionHistoryQuery(serializers.Serializer):
    view = serializers.ChoiceField(choices=["current", "previous", "unclaimed"], default="current")
    page = serializers.IntegerField(min_value=1, max_value=2147483647, default=1)


class TerminalPrescriptionHistory(TerminalPrescriptionList):
    next = serializers.IntegerField(allow_null=True)


class TerminalPrescriptionSelection(ResumeCheckoutInputSerializer):
    lines = PrescriptionSelectionLine(many=True, allow_empty=False, max_length=50)
    language = serializers.ChoiceField(choices=["en", "ar"])
    print_requested = serializers.BooleanField()
    idempotency_key = serializers.UUIDField()


@method_decorator(never_cache, name="dispatch")
@method_decorator(sensitive_post_parameters(), name="dispatch")
class TerminalPrescriptionView(TerminalOrderView):
    permission_classes = [HasTerminalAccess, IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        require_customer(request.user)

    def record(self, request, pk):
        row = Prescription.objects.select_related("customer__user").filter(
            pk=pk, customer_id=request.user.pk, disputed=False).first()
        if row is None:
            raise AuthError("Prescription not found.", 404)
        return row


class TerminalPrescriptionsView(TerminalPrescriptionView):
    fields = ("id", "reference", "issued_at", "expires_at")

    @extend_schema(tags=["Terminal · Prescriptions"], operation_id="terminal_prescriptions_list", responses=TerminalPrescriptionList)
    def get(self, request):
        now = timezone.now()
        records = self.records()
        return Response({
            "prescriptions": [self.summary(item, now) for item in self.claimed(request, records, now)[:100]],
            "unclaimed": list(self.unclaimed(request, records)[:100]),
        })

    @staticmethod
    def records():
        return Prescription.objects.filter(disputed=False).order_by("-issued_at", "-pk")

    def unclaimed(self, request, records):
        return records.filter(customer__isnull=True, patient_phone_number=request.user.phone_number).values(*self.fields)

    def claimed(self, request, records, now, view=None):
        waiting = terminal_collection_orders(Order.objects.filter(
            customer_id=request.user.pk, items__prescription_line__prescription_id=OuterRef("pk"),
        ), now)
        here = waiting.filter(terminal=request.auth["terminal"])
        current = {"revoked_at__isnull": True, "expires_at__gt": now, "has_allowance": True}
        claimed = remaining_allowance(records.filter(customer_id=request.user.pk))
        if view == "current":
            claimed = claimed.filter(**current)
        elif view == "previous":
            claimed = claimed.exclude(**current)
        return claimed.annotate(
            awaiting_collection=Exists(waiting), collection_here=Exists(here),
            collection_order_id=Coalesce(
                Subquery(here.order_by("created_at", "pk").values("pk")[:1]),
                Subquery(waiting.order_by("created_at", "pk").values("pk")[:1]),
            ), doctor_identity=F("snapshot__doctor"), clinic_identity=F("snapshot__clinic"),
        ).values(*self.fields, "revoked_at", "has_allowance", "awaiting_collection", "collection_order_id",
                 "collection_here", "doctor_identity", "clinic_identity")

    @staticmethod
    def summary(item, now):
        if item.pop("revoked_at"):
            status = "REVOKED"
        elif item["expires_at"] <= now:
            status = "EXPIRED"
        else:
            status = "ACTIVE" if item["has_allowance"] else "FULFILLED"
        item["status"] = status
        item.pop("has_allowance")
        item["doctor"] = item.pop("doctor_identity")
        item["clinic"] = item.pop("clinic_identity")
        return item


class TerminalPrescriptionHistoryView(TerminalPrescriptionsView):
    @extend_schema(tags=["Terminal · Prescriptions"], parameters=[TerminalPrescriptionHistoryQuery],
                   responses=TerminalPrescriptionHistory)
    def get(self, request):
        form = TerminalPrescriptionHistoryQuery(data=request.query_params)
        form.is_valid(raise_exception=True)
        view = form.validated_data["view"]
        page = form.validated_data["page"]
        now = timezone.now()
        records = self.records()
        limit = 20
        offset = (page - 1) * limit
        if view == "unclaimed":
            rows = list(self.unclaimed(request, records)[offset:offset + limit + 1])
            result = {"prescriptions": [], "unclaimed": rows[:limit]}
        else:
            rows = list(self.claimed(request, records, now, view)[offset:offset + limit + 1])
            result = {"prescriptions": [self.summary(item, now) for item in rows[:limit]], "unclaimed": []}
        result["next"] = page + 1 if len(rows) > limit else None
        return Response(TerminalPrescriptionHistory(result).data)


class TerminalPrescriptionDetailView(TerminalPrescriptionView):
    @extend_schema(tags=["Terminal · Prescriptions"], responses=CustomerPrescriptionOutput)
    def get(self, request, prescription_id):
        return Response(customer_data(self.record(request, prescription_id), request.auth["terminal"]))


class TerminalPrescriptionClaimView(TerminalPrescriptionView):
    @extend_schema(tags=["Terminal · Prescriptions"], request=None, responses={204: None})
    def post(self, request, prescription_id):
        enforce_limit("prescription-claim", str(request.user.pk), 20, 300)
        claim(request.user, prescription_id)
        return Response(status=204)


class TerminalPrescriptionCheckoutView(TerminalPrescriptionView, CheckoutView):
    input_serializer = TerminalPrescriptionSelection

    @extend_schema(tags=["Terminal · Prescriptions"], request=TerminalPrescriptionSelection, responses=CheckoutOutputSerializer)
    def post(self, request, prescription_id):
        return super().post(request)

    def reserve(self, request, terminal, raw, session_id, data):
        row = self.record(request, self.kwargs["prescription_id"])
        enforce_limit("prescription-checkout", str(request.user.pk), 20, 300)
        kashier_services.checkout_base_url("TERMINAL")
        key = str(data["idempotency_key"])
        customer = request.user.customer
        if not Order.objects.filter(idempotency_key=key, customer=customer, terminal=terminal).exists():
            if not kashier_services.saved_cards(customer):
                raise AuthError("A saved card from a Hub purchase is required.", 400)
        return reserve_order(terminal=terminal, customer=customer, channel="TERMINAL", terminal_session_id=session_id,
            email=request.user.email, items=selection_items(data["lines"], row.pk), prescription_selection=data["lines"],
            cart_version="prescription-selection", language=data["language"], print_requested=data["print_requested"],
            idempotency_key=key, prevent_duplicate_checkout=True)
