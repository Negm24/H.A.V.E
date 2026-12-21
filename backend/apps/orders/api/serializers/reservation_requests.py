from rest_framework import serializers

from apps.orders.models import ReservationRequest


class ReservationPackSerializer(serializers.Serializer):
    line_id = serializers.IntegerField()
    name_en = serializers.CharField()
    name_ar = serializers.CharField()
    quantity = serializers.IntegerField()


class ReservationOfferSerializer(serializers.Serializer):
    availability = serializers.ChoiceField(choices=["AVAILABLE", "UNAVAILABLE", "AT_DEADLINE", "CLOSED"])
    mode = serializers.ChoiceField(choices=["EXTEND", "RESERVE_AGAIN"])
    offer = serializers.CharField(allow_null=True)
    items = ReservationPackSerializer(many=True)
    proposed_until = serializers.DateTimeField(allow_null=True)
    reserved_until = serializers.DateTimeField()
    deadline = serializers.DateTimeField()
    remaining_packs = serializers.IntegerField()
    request_id = serializers.IntegerField(allow_null=True)
    status = serializers.ChoiceField(choices=ReservationRequest.Status.choices, allow_null=True)
    approved_until = serializers.DateTimeField(allow_null=True)
    decided_at = serializers.DateTimeField(allow_null=True)
    hold_started_at = serializers.DateTimeField()
    approved_items = ReservationPackSerializer(many=True)


class AlternatePickupSerializer(serializers.Serializer):
    name = serializers.CharField()
    address_en = serializers.CharField()
    address_ar = serializers.CharField()
    latitude = serializers.DecimalField(max_digits=9, decimal_places=6)
    longitude = serializers.DecimalField(max_digits=9, decimal_places=6)
    pack_count = serializers.IntegerField()


class HubReservationOfferSerializer(ReservationOfferSerializer):
    alternatives = AlternatePickupSerializer(many=True)


class ReservationSubmissionSerializer(serializers.Serializer):
    submission_id = serializers.UUIDField()
    offer = serializers.CharField(max_length=64)
    reason = serializers.CharField(max_length=500, default="", allow_blank=True)


class ReservationQueueQuerySerializer(serializers.Serializer):
    page = serializers.IntegerField(min_value=1, max_value=100_000, default=1)


class ReservationQueueRowSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    order_id = serializers.UUIDField()
    order_number = serializers.CharField()
    customer_name = serializers.CharField()
    kiosk = serializers.CharField()
    mode = serializers.ChoiceField(choices=["EXTEND", "RESERVE_AGAIN"])
    created_at = serializers.DateTimeField()


class ReservationQueueSerializer(serializers.Serializer):
    items = ReservationQueueRowSerializer(many=True)
    total = serializers.IntegerField()
    page = serializers.IntegerField()
    page_size = serializers.IntegerField()


class OwnerReservationOfferSerializer(ReservationOfferSerializer):
    order_id = serializers.UUIDField()
    order_number = serializers.CharField()
    customer_name = serializers.CharField()
    kiosk = serializers.CharField()
    created_at = serializers.DateTimeField()
    reason = serializers.CharField(allow_blank=True)
    requested_items = ReservationPackSerializer(many=True)
    changed = serializers.BooleanField(default=False)


class ReservationDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["accept", "refuse"])
    offer = serializers.CharField(max_length=64, default="", allow_blank=True)
