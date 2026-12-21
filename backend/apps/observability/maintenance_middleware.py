from django.db import DatabaseError
from django.http import JsonResponse

from .frontend_maintenance import App, Mode, MAINTENANCE_MESSAGE, state


class FrontendMaintenanceMiddleware:
    """Stop new Advisor/Admin writes after the Owner starts their drain."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            path = request.path_info
            app = None
            if path.startswith(("/api/v1/advisor/", "/api/v1/auth/doctors/")):
                app = App.ADVISOR
            elif path.startswith(("/api/v1/owner/", "/api/v1/auth/owners/")):
                app = App.ADMIN
            if app:
                try:
                    if state(app).mode != Mode.LIVE:
                        return JsonResponse({"detail": MAINTENANCE_MESSAGE, "code": "frontend_maintenance"},
                                            status=503, headers={"Retry-After": "15", "Cache-Control": "no-store"})
                except DatabaseError:
                    return JsonResponse({"detail": "This service is temporarily unavailable."}, status=503,
                                        headers={"Cache-Control": "no-store"})
        return self.get_response(request)
