from django.urls import path

from .views import MedicineRecommendationView

urlpatterns = [
    path(
        "medicine-recommendations/",
        MedicineRecommendationView.as_view(),
        name="medicine-recommendations",
    ),
]
