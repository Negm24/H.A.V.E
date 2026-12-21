from io import BytesIO

from django.core.handlers.asgi import ASGIRequest
from django.http import HttpResponse
from django.test import SimpleTestCase, override_settings
from django.urls import reverse

from config.development_middleware import DevelopmentHttpsMiddleware
from config.owner_boundary import OwnerBoundaryMiddleware


class HealthEndpointTests(SimpleTestCase):
    def test_get_returns_ok_without_authentication(self):
        response = self.client.get(reverse("health"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/json")
        self.assertEqual(response.json(), {"status": "ok"})

    def test_other_methods_are_not_allowed(self):
        for method in ("post", "put", "patch", "delete", "head", "options"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(reverse("health"))

                self.assertEqual(response.status_code, 405)
                self.assertEqual(response["Allow"], "GET")



@override_settings(ALLOWED_HOSTS=["*"], OWNER_ALLOWED_AUTHORITIES=["localhost:5176", "device.example.ts.net:9443"])
class OwnerAsgiBoundaryTests(SimpleTestCase):
    @override_settings(DEVELOPMENT_PUBLIC_ORIGINS=[
        "https://device.example.ts.net", "https://device.example.ts.net:8443", "https://device.example.ts.net:9443",
    ])
    def test_proxy_https_is_restored_for_asgi_before_the_owner_boundary(self):
        private = "https://device.example.ts.net:9443"

        def endpoint(request):
            self.assertTrue(request.is_secure())
            self.assertTrue(request.build_absolute_uri().startswith(private + "/"))
            response = HttpResponse(status=204)
            response.set_cookie("verification", "dummy")
            return response

        middleware = DevelopmentHttpsMiddleware(OwnerBoundaryMiddleware(endpoint))

        def post(host="device.example.ts.net:9443", **headers):
            path = "/api/v1/auth/owners/login/"
            scope = {"type": "http", "method": "POST", "scheme": "http", "path": path,
                     "headers": [(key.replace("_", "-").encode(), value.encode())
                                 for key, value in {"host": host, **headers}.items()]}
            return middleware(ASGIRequest(scope, BytesIO()))

        for headers in ({"origin": private}, {"referer": private + "/login"},
                        {"origin": private, "referer": private + "/login"}):
            response = post(x_have_forwarded_proto="https", **headers)
            self.assertEqual(response.status_code, 204)
            self.assertTrue(response.cookies["verification"]["secure"])

        for headers in ({"origin": "http://device.example.ts.net:9443"},
                        {"origin": "https://device.example.ts.net:8443"},
                        {"origin": private, "referer": "https://device.example.ts.net/login"}):
            self.assertEqual(post(x_have_forwarded_proto="https", **headers).status_code, 403)

        self.assertEqual(post(origin=private, x_forwarded_proto="https").status_code, 400)
        self.assertEqual(post(host="device.example.ts.net", origin=private,
                              x_have_forwarded_proto="https").status_code, 404)
