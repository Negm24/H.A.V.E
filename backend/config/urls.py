"""
URL configuration for config project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.conf import settings
from django.urls import include, path, re_path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from config.views import health
from config.media import catalogue_image
from apps.observability.api.urls import owner_urlpatterns as technical_urls, public_urlpatterns as telemetry_urls, internal_urlpatterns as host_agent_urls
from apps.observability.maintenance_api import FrontendMaintenanceListView, FrontendMaintenanceView, gateway_modes
from apps.catalogue.api.urls import hub_urlpatterns
from apps.orders.api.urls import hub_urlpatterns as hub_orders, terminal_urlpatterns as terminal_orders, owner_urlpatterns as owner_orders
from apps.payments.api.urls import hub_urlpatterns as hub_payments
from apps.prescriptions import terminal_views as terminal_rx
from apps.prescriptions.customer_views import CustomerPrescriptionCoverageView, CustomerPrescriptionsView, CustomerPrescriptionDetailView, CustomerPrescriptionClaimView, HubPrescriptionHistoryView, PrescriptionCheckoutView

urlpatterns = [
    path("api/v1/terminals/prescriptions/", terminal_rx.TerminalPrescriptionsView.as_view()),
    path("api/v1/terminals/prescriptions/history/", terminal_rx.TerminalPrescriptionHistoryView.as_view()),
    path("api/v1/terminals/prescriptions/<uuid:prescription_id>/", terminal_rx.TerminalPrescriptionDetailView.as_view()),
    path("api/v1/terminals/prescriptions/<uuid:prescription_id>/claim/", terminal_rx.TerminalPrescriptionClaimView.as_view()),
    path("api/v1/terminals/orders/prescriptions/<uuid:prescription_id>/checkout/", terminal_rx.TerminalPrescriptionCheckoutView.as_view()),
    path("api/v1/hub/prescriptions/", CustomerPrescriptionsView.as_view(), name="hub-prescriptions"),
    path("api/v1/hub/prescriptions/history/", HubPrescriptionHistoryView.as_view(), name="hub-prescription-history"),
    path("api/v1/hub/prescriptions/checkout/", PrescriptionCheckoutView.as_view(), name="hub-prescription-checkout"),
    path("api/v1/hub/prescriptions/<uuid:prescription_id>/coverage/", CustomerPrescriptionCoverageView.as_view(), name="hub-prescription-coverage"),
    path("api/v1/hub/prescriptions/<uuid:prescription_id>/", CustomerPrescriptionDetailView.as_view(), name="hub-prescription-detail"),
    path("api/v1/hub/prescriptions/<uuid:prescription_id>/claim/", CustomerPrescriptionClaimView.as_view(), name="hub-prescription-claim"),
    path("api/v1/advisor/", include("apps.prescriptions.urls")),
    path("api/v1/advisor/", include("apps.medicine_rag.api.urls")),
    path("api/v1/owner/technical/frontend-maintenance/", FrontendMaintenanceListView.as_view()),
    path("api/v1/owner/technical/frontend-maintenance/<str:app>/", FrontendMaintenanceView.as_view()),
    path("api/v1/owner/technical/", include(technical_urls)),
    path("api/v1/owner/", include("apps.operations.api.urls")),
    path("api/v1/telemetry/", include(telemetry_urls)),
    path("internal/host-agent/", include(host_agent_urls)),
    path("internal/frontend-modes/", gateway_modes),
    re_path(r"^media/(?P<path>.+)$", catalogue_image, name="catalogue-image"),
    path("api/v1/health/", health, name="health"),
    path("api/v1/auth/", include("apps.accounts.api.urls")),
    path("api/v1/terminals/", include("apps.terminals.api.urls")),
    path("api/v1/hub/catalogue/", include(hub_urlpatterns)),
    path("api/v1/hub/cart/", include("apps.carts.api.urls")),
    path("api/v1/hub/orders/", include(hub_orders)),
    path("api/v1/hub/payments/", include(hub_payments)),
    path("api/v1/terminals/orders/", include(terminal_orders)),
    path("api/v1/auth/owners/orders/", include(owner_orders)),
    path("api/v1/payments/", include("apps.payments.api.urls")),
]

# Interactive documentation is local-only for this increment.
if settings.DEBUG:
    urlpatterns += [
        path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
        path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    ]
