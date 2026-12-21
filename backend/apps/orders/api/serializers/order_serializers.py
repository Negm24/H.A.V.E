from rest_framework import serializers
from drf_spectacular.utils import extend_schema_serializer
from apps.terminals.api.serializers.session_serializers import TerminalSessionOutputSerializer


class CheckoutInputSerializer(serializers.Serializer):
    terminal_serial = serializers.CharField(max_length=100, required=False)
    cart_version = serializers.CharField(max_length=100)
    email = serializers.EmailField(max_length=254, required=False)
    language = serializers.ChoiceField(choices=["en", "ar"], default="en")
    print_requested = serializers.BooleanField(default=False)
    idempotency_key = serializers.UUIDField()
    return_simulator_id = serializers.RegexField(r"^[a-f0-9]{32}$", required=False, allow_blank=True)


class ReorderInputSerializer(serializers.Serializer):
    cart_version = serializers.CharField(max_length=100)
    replace_existing = serializers.BooleanField(default=False)


class ResumeCheckoutInputSerializer(serializers.Serializer):
    return_simulator_id = serializers.RegexField(r"^[a-f0-9]{32}$", required=False, allow_blank=True)


class ReconciliationInputSerializer(serializers.Serializer):
    session_id = serializers.RegexField(r"^[A-Za-z0-9_-]{1,100}$", required=False)


class CollectionTerminalOutputSerializer(serializers.Serializer):
    serial_number = serializers.CharField()
    display_name = serializers.CharField()
    address_en = serializers.CharField()
    address_ar = serializers.CharField()
    status = serializers.CharField()
    is_disabled = serializers.BooleanField(required=False)
    latitude = serializers.DecimalField(max_digits=9, decimal_places=6, required=False)
    longitude = serializers.DecimalField(max_digits=9, decimal_places=6, required=False)
    occupancy = serializers.ChoiceField(choices=["FREE", "IN_USE", "OWN_SESSION", "UNKNOWN"], required=False)
    cart_total_quantity = serializers.IntegerField(allow_null=True, required=False)
    cart_available = serializers.BooleanField(required=False)


class CollectionTerminalSummarySerializer(serializers.Serializer):
    serial_number = serializers.CharField()
    display_name = serializers.CharField()
    count = serializers.IntegerField()


class OrderSummaryOutputSerializer(serializers.Serializer):
    ready_order_id = serializers.UUIDField(allow_null=True)
    awaiting_collection_count = serializers.IntegerField()
    at_terminal_count = serializers.IntegerField()
    elsewhere_count = serializers.IntegerField()
    collection_terminals = CollectionTerminalSummarySerializer(many=True)
    awaiting_payment_count = serializers.IntegerField(required=False)
    attention_count = serializers.IntegerField(required=False)


class TerminalOrderSummaryOutputSerializer(OrderSummaryOutputSerializer):
    flexible_collection_count = serializers.IntegerField(required=False)
    ready_order_id = serializers.UUIDField(allow_null=True)
    ready_elsewhere_terminals = CollectionTerminalSummarySerializer(many=True)


class TerminalOrderHistoryQuerySerializer(serializers.Serializer):
    view = serializers.ChoiceField(choices=["all", "ready", "unpaid", "elsewhere"], default="all")
    page = serializers.IntegerField(min_value=1, max_value=2147483647, default=1)


class TerminalOrderHistoryLocationSerializer(serializers.Serializer):
    serial_number = serializers.CharField()
    display_name = serializers.CharField()


class TerminalOrderHistoryRowSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    order_number = serializers.CharField()
    terminal = TerminalOrderHistoryLocationSerializer()
    status = serializers.CharField()
    payment_state = serializers.ChoiceField(choices=["AWAITING_PAYMENT", "CHECKING_PAYMENT", "PAID", "FAILED", "EXPIRED"])
    paid_at = serializers.DateTimeField(allow_null=True)
    expires_at = serializers.DateTimeField()
    created_at = serializers.DateTimeField()
    collection_deadline = serializers.DateTimeField(allow_null=True)
    collection_reserved_until = serializers.DateTimeField(allow_null=True, required=False)
    collection_required = serializers.BooleanField()
    can_collect = serializers.BooleanField()
    can_resume = serializers.BooleanField()
    cancellation_reason = serializers.CharField()
    payment_status = serializers.CharField(allow_null=True)
    refund_status = serializers.CharField(allow_null=True)
    customer_payable_amount = serializers.DecimalField(max_digits=12, decimal_places=2)
    currency = serializers.CharField()


class TerminalOrderHistoryOutputSerializer(serializers.Serializer):
    results = TerminalOrderHistoryRowSerializer(many=True)
    next = serializers.IntegerField(allow_null=True)


class HubOrderHistoryQuerySerializer(TerminalOrderHistoryQuerySerializer):
    view = serializers.ChoiceField(choices=["all", "ready", "unpaid"], default="all")


class HubOrderHistoryRowSerializer(TerminalOrderHistoryRowSerializer):
    pack_count = serializers.IntegerField()
    remaining_pack_count = serializers.IntegerField(required=False)


class HubOrderHistoryOutputSerializer(TerminalOrderHistoryOutputSerializer):
    results = HubOrderHistoryRowSerializer(many=True)


class OrderItemOutputSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    product_id = serializers.IntegerField()
    name_en = serializers.CharField()
    name_ar = serializers.CharField()
    pack_description = serializers.CharField()
    unit_price = serializers.DecimalField(max_digits=12, decimal_places=2)
    quantity_requested = serializers.IntegerField()
    quantity_dispensed = serializers.IntegerField()
    quantity_refunded = serializers.IntegerField(required=False)
    line_total = serializers.DecimalField(max_digits=12, decimal_places=2)
    dispense_status = serializers.CharField()


class ReceiptOutputSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    receipt_number = serializers.CharField()
    issued_at = serializers.DateTimeField()
    snapshot = serializers.JSONField()
    email_sent_at = serializers.DateTimeField(allow_null=True)


class CollectionQuoteItemSerializer(serializers.Serializer):
    line_id = serializers.IntegerField()
    name_en = serializers.CharField()
    name_ar = serializers.CharField()
    quantity = serializers.IntegerField()


class CollectionAvailabilitySerializer(serializers.Serializer):
    pack_count = serializers.IntegerField()
    remaining_pack_count = serializers.IntegerField()
    remaining_reserved_pack_count = serializers.IntegerField(required=False)
    reserved_until = serializers.DateTimeField(allow_null=True)
    reservation_kiosk = serializers.CharField()
    items = CollectionQuoteItemSerializer(many=True)


class CollectionQuoteSerializer(CollectionAvailabilitySerializer):
    quote = serializers.CharField()


class CollectionConfirmSerializer(serializers.Serializer):
    quote = serializers.CharField(max_length=16384, required=False)


class PickupAllocationOutputSerializer(serializers.Serializer):
    line_id = serializers.IntegerField()
    stock_id = serializers.IntegerField()
    quantity = serializers.IntegerField()


class PickupLocationOutputSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    terminal_name = serializers.CharField()
    terminal_serial = serializers.CharField()
    confirmed_at = serializers.DateTimeField()
    pack_count = serializers.IntegerField()
    items = PickupAllocationOutputSerializer(many=True)


class OrderOutputSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    order_number = serializers.CharField()
    status = serializers.CharField()
    channel = serializers.CharField()
    collection_required = serializers.BooleanField()
    cart_preserved = serializers.BooleanField()
    payment_state = serializers.ChoiceField(choices=["AWAITING_PAYMENT", "CHECKING_PAYMENT", "PAID", "FAILED", "EXPIRED"])
    can_resume = serializers.BooleanField()
    customer_id = serializers.CharField(allow_null=True)
    terminal = CollectionTerminalOutputSerializer()
    currency = serializers.CharField()
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2)
    total = serializers.DecimalField(max_digits=12, decimal_places=2)
    customer_payable_amount = serializers.DecimalField(max_digits=12, decimal_places=2)
    total_paid = serializers.DecimalField(max_digits=12, decimal_places=2)
    total_refunded = serializers.DecimalField(max_digits=12, decimal_places=2)
    email_receipt_to = serializers.EmailField()
    language = serializers.CharField()
    print_requested = serializers.BooleanField()
    created_at = serializers.DateTimeField()
    expires_at = serializers.DateTimeField()
    paid_at = serializers.DateTimeField(allow_null=True)
    collection_deadline = serializers.DateTimeField(allow_null=True)
    collection_reserved_until = serializers.DateTimeField(allow_null=True, required=False)
    remaining_pack_count = serializers.IntegerField(required=False)
    reserved_pack_count = serializers.IntegerField(required=False)
    pickup_locations = PickupLocationOutputSerializer(many=True, required=False)
    pickup_regenerate_after = serializers.DateTimeField(required=False)
    uncollected_amount = serializers.DecimalField(max_digits=12, decimal_places=2, allow_null=True, required=False)
    completed_at = serializers.DateTimeField(allow_null=True)
    cancellation_reason = serializers.CharField()
    items = OrderItemOutputSerializer(many=True)
    receipt = ReceiptOutputSerializer(allow_null=True)
    simulated = serializers.BooleanField()
    can_collect = serializers.BooleanField()
    can_continue_session = serializers.BooleanField(required=False)
    payment_status = serializers.CharField(allow_null=True)
    refund_status = serializers.CharField(allow_null=True)


class CheckoutOutputSerializer(serializers.Serializer):
    order = OrderOutputSerializer()
    checkout_url = serializers.URLField(allow_null=True)


class CheckoutErrorOutputSerializer(serializers.Serializer):
    detail = serializers.CharField()
    code = serializers.ChoiceField(choices=["CART_CHANGED", "PAYMENT_CHECKING"], required=False)


@extend_schema_serializer(component_name="PaymentSessionContinuationOutput")
class PaymentSessionContinuationOutputSerializer(TerminalSessionOutputSerializer):
    session_expires_in = serializers.IntegerField()
    language = serializers.ChoiceField(choices=["en", "ar"])
