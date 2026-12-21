from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from apps.accounts.security.errors import AuthError
from apps.operations.audit import record_activity
from apps.orders.models import CollectionPolicy
from apps.orders.services.collection_policy import collection_policy, collection_policy_defaults

from .views import OwnerView


class CollectionPolicySerializer(serializers.Serializer):
    enabled = serializers.BooleanField()
    reservation_seconds = serializers.IntegerField(min_value=1, max_value=2_147_483_647)
    window_seconds = serializers.IntegerField(min_value=1, max_value=2_147_483_647)
    revision = serializers.IntegerField(min_value=0)

    def validate(self, data):
        if data["reservation_seconds"] > data["window_seconds"]:
            raise serializers.ValidationError({
                "reservation_seconds": "The stock hold must fit within the collection window.",
            })
        return data


class CollectionPolicyView(OwnerView):
    @extend_schema(tags=["Owner · Orders"], responses=CollectionPolicySerializer)
    def get(self, request):
        return Response(CollectionPolicySerializer(collection_policy()).data)

    @extend_schema(tags=["Owner · Orders"], request=CollectionPolicySerializer, responses=CollectionPolicySerializer)
    @transaction.atomic
    def patch(self, request):
        form = CollectionPolicySerializer(data=request.data)
        form.is_valid(raise_exception=True)
        updated = form.validated_data
        policy, _ = CollectionPolicy.objects.select_for_update().get_or_create(
            pk=1, defaults=collection_policy_defaults())
        if policy.revision != updated["revision"]:
            raise AuthError("Load the latest collection policy before editing it again.", 409)
        fields = ("enabled", "reservation_seconds", "window_seconds")
        previous = {field: getattr(policy, field) for field in fields}
        if any(previous[field] != updated[field] for field in fields):
            for field in fields:
                setattr(policy, field, updated[field])
            policy.revision += 1
            policy.save(update_fields=[*fields, "revision"])
            record_activity(actor=request.user, action="collection_policy.update",
                target_type="collection_policy", target_id="1",
                metadata={**updated, "revision": policy.revision,
                    **{f"previous_{field}": value for field, value in previous.items()}})
        return Response(CollectionPolicySerializer(policy).data)
