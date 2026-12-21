from django.urls import path, re_path
from .views.payment_views import KashierWebhookView, SavedCardRemovalView, SavedCardsView, PaymentReturnView

urlpatterns = [path("kashier/webhook/", KashierWebhookView.as_view(), name="kashier-webhook"),
    path("return/<uuid:order_id>/", PaymentReturnView.as_view(), name="payment-return")]
hub_urlpatterns = [
    path("cards/", SavedCardsView.as_view(), name="hub-saved-cards"),
    re_path(r"^cards/(?P<card_id>[0-9a-f]{64})/$", SavedCardRemovalView.as_view(), name="hub-remove-saved-card"),
]
