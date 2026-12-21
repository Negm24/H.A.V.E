from django.db.models import Case, Exists, F, OuterRef, Value, When
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_post_parameters
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from apps.accounts.security.challenges import enforce_limit
from apps.accounts.security.errors import AuthError
from apps.orders.api.views.hub_views import HubOrderView
from apps.orders.api.views.shared_views import _data
from apps.orders.api.serializers.order_serializers import CheckoutOutputSerializer
from apps.orders.models import Order
from apps.orders.services.order_services import reserve_order
from apps.orders.services.errors import CheckoutConflict
from apps.payments.services.payment_services import start_checkout
from apps.payments.services.kashier_services import checkout_base_url
from apps.terminals.models import Terminal
from .models import Prescription, PrescriptionLine
from .customer_services import claim, customer_data, remaining_allowance, require_customer


class PrescriptionSelectionLine(serializers.Serializer):
    line_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, max_value=10000)


class PrescriptionCheckoutInput(serializers.Serializer):
    terminal_serial = serializers.CharField(max_length=100)
    lines = PrescriptionSelectionLine(many=True, allow_empty=False, max_length=50)
    idempotency_key = serializers.UUIDField()
    language = serializers.ChoiceField(choices=["en", "ar"], default="en")


class CustomerPrescriptionMedicine(serializers.Serializer):
    id = serializers.IntegerField()
    product_id = serializers.IntegerField()
    name_en = serializers.CharField()
    strength = serializers.CharField()
    dosage_form = serializers.CharField()
    pack_description = serializers.CharField()
    instructions = serializers.CharField()
    instructions_ar = serializers.CharField(required=False)
    authorized_packs = serializers.IntegerField()
    dispensed_packs = serializers.IntegerField()
    held_packs = serializers.IntegerField()
    available_packs = serializers.IntegerField()
    total_remaining_packs = serializers.IntegerField()
    refills_remaining = serializers.IntegerField()
    supply_number = serializers.IntegerField()
    stock_quantity = serializers.IntegerField(allow_null=True)
    purchase_limit = serializers.IntegerField()
    price = serializers.DecimalField(max_digits=12, decimal_places=2)
    image_url = serializers.CharField(allow_null=True)
    unavailable_reason = serializers.CharField(allow_null=True)


class PrescriptionDoctorIdentity(serializers.Serializer):
    first_name = serializers.CharField()
    last_name = serializers.CharField()
    name_ar = serializers.CharField(required=False)


class PrescriptionClinicIdentity(serializers.Serializer):
    name = serializers.CharField()
    name_ar = serializers.CharField(required=False)
    address = serializers.CharField()
    address_ar = serializers.CharField(required=False)


class PrescriptionPatientIdentity(serializers.Serializer):
    first_name = serializers.CharField()
    last_name = serializers.CharField()
    date_of_birth = serializers.DateField()


class PrescriptionOrderSummary(serializers.Serializer):
    at_this_terminal = serializers.BooleanField(required=False)
    collection_required = serializers.BooleanField(required=False)
    id = serializers.UUIDField()
    order_number = serializers.CharField()
    status = serializers.CharField()
    paid_at = serializers.DateTimeField(allow_null=True)
    collection_deadline = serializers.DateTimeField(allow_null=True)
    kiosk_name = serializers.CharField()
    address_en = serializers.CharField()
    address_ar = serializers.CharField()


class CustomerPrescriptionOutput(serializers.Serializer):
    id = serializers.UUIDField()
    reference = serializers.CharField()
    status = serializers.ChoiceField(choices=["ACTIVE", "EXPIRED", "REVOKED", "FULFILLED", "DISPUTED"])
    issued_at = serializers.DateTimeField()
    expires_at = serializers.DateTimeField()
    claimed_at = serializers.DateTimeField(allow_null=True)
    doctor = PrescriptionDoctorIdentity()
    clinic = PrescriptionClinicIdentity()
    patient = PrescriptionPatientIdentity()
    lines = CustomerPrescriptionMedicine(many=True)
    orders = serializers.ListField(child=serializers.UUIDField())
    order_summaries = PrescriptionOrderSummary(many=True)


class UnclaimedPrescriptionOutput(serializers.Serializer):
    id = serializers.UUIDField()
    reference = serializers.CharField()
    issued_at = serializers.DateTimeField()
    expires_at = serializers.DateTimeField()


class CustomerPrescriptionListOutput(serializers.Serializer):
    prescriptions = CustomerPrescriptionOutput(many=True)
    unclaimed = UnclaimedPrescriptionOutput(many=True)


class HubPrescriptionHistoryQuery(serializers.Serializer):
    view = serializers.ChoiceField(choices=["current", "previous", "unclaimed"], default="current")
    page = serializers.IntegerField(min_value=1, max_value=2147483647, default=1)


class HubPrescriptionSummary(UnclaimedPrescriptionOutput):
    status = serializers.ChoiceField(choices=["ACTIVE", "EXPIRED", "REVOKED", "FULFILLED"])
    doctor = PrescriptionDoctorIdentity(source="doctor_identity")
    clinic = PrescriptionClinicIdentity(source="clinic_identity")
    awaiting_collection = serializers.BooleanField()
    order_in_progress = serializers.BooleanField()
    has_held_packs = serializers.BooleanField()


class HubPrescriptionHistory(serializers.Serializer):
    prescriptions = HubPrescriptionSummary(many=True)
    unclaimed = UnclaimedPrescriptionOutput(many=True)
    next = serializers.IntegerField(allow_null=True)


@method_decorator(never_cache, name="dispatch")
@method_decorator(sensitive_post_parameters(), name="dispatch")
class CustomerPrescriptionView(HubOrderView):
    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        require_customer(request.user)

    def owned_prescription(self, request, pk):
        row = Prescription.objects.select_related("customer__user").filter(pk=pk, customer_id=request.user.pk, disputed=False).first()
        if not row:
            raise AuthError("Prescription not found.", 404)
        return row


class CustomerPrescriptionsView(CustomerPrescriptionView):
    @extend_schema(tags=["Hub · Prescriptions"], operation_id="hub_prescriptions_list", responses=CustomerPrescriptionListOutput)
    def get(self, request):
        rows = Prescription.objects.select_related("customer__user").filter(customer_id=request.user.pk, disputed=False).order_by("-issued_at", "-pk")[:100]
        unclaimed = Prescription.objects.filter(customer__isnull=True, disputed=False,
            patient_phone_number=request.user.phone_number).order_by("-issued_at", "-pk")[:100]
        return Response({"prescriptions": [customer_data(row) for row in rows],
            "unclaimed": list(unclaimed.values("id", "reference", "issued_at", "expires_at"))})


class HubPrescriptionHistoryView(CustomerPrescriptionView):
    @extend_schema(tags=["Hub · Prescriptions"], parameters=[HubPrescriptionHistoryQuery],
                   responses=HubPrescriptionHistory)
    def get(self, request):
        form = HubPrescriptionHistoryQuery(data=request.query_params)
        form.is_valid(raise_exception=True)
        view, page = form.validated_data["view"], form.validated_data["page"]
        size = 20
        offset = (page - 1) * size
        fields = ("id", "reference", "issued_at", "expires_at")
        records = Prescription.objects.filter(disputed=False).order_by("-issued_at", "-pk")
        if view == "unclaimed":
            rows = list(records.filter(customer__isnull=True, patient_phone_number=request.user.phone_number)
                        .values(*fields)[offset:offset + size + 1])
            result = {"unclaimed": rows[:size], "prescriptions": []}
        else:
            now = timezone.now()
            current = {"revoked_at__isnull": True, "expires_at__gt": now, "has_allowance": True}
            claimed = remaining_allowance(records.filter(customer_id=request.user.pk))
            claimed = claimed.filter(**current) if view == "current" else claimed.exclude(**current)
            linked = Order.objects.filter(customer_id=request.user.pk,
                items__prescription_line__prescription_id=OuterRef("pk"))
            rows = list(claimed.annotate(
                status=Case(When(revoked_at__isnull=False, then=Value("REVOKED")),
                            When(expires_at__lte=now, then=Value("EXPIRED")),
                            When(has_allowance=False, then=Value("FULFILLED")),
                            default=Value("ACTIVE")),
                doctor_identity=F("snapshot__doctor"), clinic_identity=F("snapshot__clinic"),
                awaiting_collection=Exists(linked.filter(status="PENDING", paid_at__isnull=False,
                                                           collection_required=True, collection_deadline__gt=now)),
                order_in_progress=Exists(linked.filter(status__in=["DISPENSING", "REVIEW_REQUIRED"])),
                has_held_packs=Exists(linked.filter(status__in=["PENDING", "DISPENSING", "REVIEW_REQUIRED"])),
            ).values(*fields, "status", "doctor_identity", "clinic_identity", "awaiting_collection", "order_in_progress",
                     "has_held_packs")[offset:offset + size + 1])
            result = {"unclaimed": [], "prescriptions": rows[:size]}
        result["next"] = page + 1 if len(rows) > size else None
        return Response(HubPrescriptionHistory(result).data)


class CustomerPrescriptionDetailView(CustomerPrescriptionView):
    @extend_schema(tags=["Hub · Prescriptions"], operation_id="hub_prescription_detail", responses=CustomerPrescriptionOutput)
    def get(self, request, prescription_id):
        row = self.owned_prescription(request, prescription_id)
        terminal = None
        if request.query_params.get("terminal"):
            terminal = Terminal.objects.filter(pk=request.query_params["terminal"]).first()
            if not terminal:
                raise AuthError("Choose a collection Kiosk.", 400)
        return Response(customer_data(row, terminal))


class CustomerPrescriptionClaimView(CustomerPrescriptionView):
    @extend_schema(tags=["Hub · Prescriptions"], request=None, responses=CustomerPrescriptionOutput)
    def post(self, request, prescription_id):
        enforce_limit("prescription-claim", str(request.user.pk), 20, 300)
        row = claim(request.user, prescription_id)
        return Response(customer_data(row))


def selection_items(selection, prescription_id=None):
    queryset = PrescriptionLine.objects.all()
    if prescription_id is not None:
        queryset = queryset.filter(prescription_id=prescription_id)
    lines = {row.pk: row for row in queryset.filter(pk__in=[item["line_id"] for item in selection])}
    if len(lines) != len(selection):
        raise AuthError("Review the selected prescription medicines.", 400)
    items = {}
    for item in selection:
        product_id = lines[item["line_id"]].product_id
        if product_id in items:
            raise AuthError("Choose a product from one prescription at a time.", 400)
        items[product_id] = item["quantity"]
    return items


class PrescriptionCheckoutView(CustomerPrescriptionView):
    @extend_schema(tags=["Hub · Prescriptions"], request=PrescriptionCheckoutInput, responses=CheckoutOutputSerializer)
    def post(self, request):
        form = PrescriptionCheckoutInput(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        enforce_limit("prescription-checkout", str(request.user.pk), 20, 300)
        checkout_base_url("HUB")
        terminal = Terminal.objects.filter(pk=data["terminal_serial"]).first()
        if not terminal:
            raise AuthError("Choose a collection Kiosk.", 400)
        items = selection_items(data["lines"])
        try:
            order = reserve_order(terminal=terminal, customer=request.user.customer, items=items,
                prescription_selection=data["lines"], cart_version="prescription-selection",
                email=request.user.email, channel="HUB", language=data["language"],
                idempotency_key=str(data["idempotency_key"]), prevent_duplicate_checkout=True)
        except CheckoutConflict as exc:
            if exc.code != "CHECKOUT_EXISTS":
                raise
            order = self.owned(request, exc.order_id)
            return Response({"order": _data(order), "checkout_url": None})
        if order.status != "PENDING" or order.paid_at:
            return Response({"order": _data(order), "checkout_url": None})
        payment, _ = start_checkout(order)
        return Response({"order": _data(order), "checkout_url": payment.checkout_url})


class KioskCoverageOutput(serializers.Serializer):
    serial_number = serializers.CharField()
    coverage = serializers.ChoiceField(choices=["all", "some", "none"])


class CustomerPrescriptionCoverageView(CustomerPrescriptionView):
    @extend_schema(tags=["Hub - Prescriptions"], operation_id="hub_prescription_coverage", responses=KioskCoverageOutput(many=True))
    def get(self, request, prescription_id):
        from .customer_services import collection_coverage
        return Response(collection_coverage(self.owned_prescription(request, prescription_id)))
