from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_post_parameters
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from apps.accounts.api.views.shared_views import CustomerSessionView
from apps.accounts.security.challenges import enforce_limit
from apps.terminals.security.authentication import TerminalSessionAuthentication
from apps.terminals.security.permissions import HasTerminalAccess
from apps.orders.services.pickup_services import issue_pass, pickup
from apps.orders.api.serializers.order_serializers import CollectionAvailabilitySerializer
from .hub_views import HubOrderView


class PickupCodeInput(serializers.Serializer):
    code = serializers.RegexField(r"^HAVE-PICKUP:[A-Za-z0-9_-]{43}$")


class PickupPassOutput(serializers.Serializer):
    code = serializers.CharField()
    expires_at = serializers.DateTimeField()
    order_id = serializers.UUIDField()
    regenerate_after = serializers.DateTimeField(required=False)


class PickupResultOutput(serializers.Serializer):
    status = serializers.CharField()
    reference_suffix = serializers.CharField()
    pack_count = serializers.IntegerField()
    expires_at = serializers.DateTimeField()
    phone_number = serializers.CharField(allow_null=True)
    collection = CollectionAvailabilitySerializer(required=False)


@method_decorator(never_cache, name="dispatch")
class HubPickupPassView(HubOrderView):
    @extend_schema(tags=["Hub · Orders"], request=None, responses=PickupPassOutput)
    def post(self, request, order_id):
        enforce_limit("pickup-issue", str(request.user.pk), 60, 300)
        return Response(issue_pass(request.user, order_id))


@method_decorator(never_cache, name="dispatch")
@method_decorator(sensitive_post_parameters(), name="dispatch")
class TerminalPickupView(CustomerSessionView):
    authentication_classes = [TerminalSessionAuthentication]
    terminal_session_required = False
    permission_classes = [HasTerminalAccess]
    action = "scan"

    @extend_schema(tags=["Terminal · Pickup"], request=PickupCodeInput, responses=PickupResultOutput)
    def post(self, request):
        form = PickupCodeInput(data=request.data)
        form.is_valid(raise_exception=True)
        terminal = request.auth["terminal"]
        enforce_limit("pickup-device", terminal.pk, 60, 300)
        return Response(pickup(terminal, form.validated_data["code"], self.action))


class TerminalPickupConfirmView(TerminalPickupView):
    action = "confirm"


class TerminalPickupDismissView(TerminalPickupView):
    action = "dismiss"
