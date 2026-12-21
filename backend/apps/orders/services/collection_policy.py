from django.conf import settings

from apps.orders.models import CollectionPolicy


def collection_policy_defaults():
    return {
        "enabled": settings.FLEXIBLE_COLLECTION_ENABLED,
        "reservation_seconds": settings.COLLECTION_RESERVATION_SECONDS,
        "window_seconds": settings.COLLECTION_WINDOW_SECONDS,
    }


def collection_policy():
    return CollectionPolicy.objects.filter(pk=1).first() or CollectionPolicy(**collection_policy_defaults())
