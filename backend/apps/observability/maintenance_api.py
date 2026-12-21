from django.http import JsonResponse
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response

from apps.accounts.api.views.shared_views import ERRORS
from .api.views import OwnerTechnicalView
from .frontend_maintenance import change_mode, owner_data
from .models import FrontendMaintenance


class MaintenanceOutput(serializers.Serializer):
    app = serializers.ChoiceField(choices=FrontendMaintenance.App.values)
    mode = serializers.ChoiceField(choices=FrontendMaintenance.Mode.values)
    requested_at = serializers.DateTimeField(allow_null=True)
    updated_at = serializers.DateTimeField()
    active_flows = serializers.IntegerField(allow_null=True)


class MaintenanceInput(serializers.Serializer):
    enabled = serializers.BooleanField()


class FrontendMaintenanceListView(OwnerTechnicalView):
    @extend_schema(responses={200: MaintenanceOutput(many=True), **ERRORS})
    def get(self, request):
        return Response([owner_data(row) for row in FrontendMaintenance.objects.order_by("app")])


class FrontendMaintenanceView(OwnerTechnicalView):
    @extend_schema(request=MaintenanceInput, responses={200: MaintenanceOutput, **ERRORS})
    def patch(self, request, app):
        serializer = MaintenanceInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(change_mode(app, serializer.validated_data["enabled"], actor=request.user))


def gateway_modes(request):
    # This fixed read exposes the same availability states as the public status
    # page. Only the gateway's outbound backend connection uses this route.
    if request.method != "GET":
        return JsonResponse({"detail": "Method not allowed."}, status=405)
    modes = dict(FrontendMaintenance.objects.values_list("app", "mode"))
    return JsonResponse(modes, headers={"Cache-Control": "no-store"})
