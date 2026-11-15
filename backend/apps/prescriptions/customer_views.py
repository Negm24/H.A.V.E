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
from apps.orders.services.order_services import reserve_order
from apps.orders.services.errors import CheckoutConflict
from apps.payments.services.payment_services import start_checkout
from apps.payments.services.kashier_services import checkout_base_url
from apps.terminals.models import Terminal
from .models import Prescription, PrescriptionLine
from .customer_services import claim, customer_data, require_customer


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


class UnclaimedPrescriptionOutput(serializers.Serializer):
    id = serializers.UUIDField()
    reference = serializers.CharField()
    issued_at = serializers.DateTimeField()
    expires_at = serializers.DateTimeField()


class CustomerPrescriptionListOutput(serializers.Serializer):
    prescriptions = CustomerPrescriptionOutput(many=True)
    unclaimed = UnclaimedPrescriptionOutput(many=True)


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
        lines = {row.pk: row for row in PrescriptionLine.objects.filter(pk__in=[item["line_id"] for item in data["lines"]])}
        if len(lines) != len(data["lines"]):
            raise AuthError("Review the selected prescription medicines.", 400)
        items = {}
        for item in data["lines"]:
            product_id = lines[item["line_id"]].product_id
            if product_id in items:
                raise AuthError("Choose a product from one prescription at a time.", 400)
            items[product_id] = item["quantity"]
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
