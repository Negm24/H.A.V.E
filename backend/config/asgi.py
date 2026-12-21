"""
ASGI config for config project.

It exposes the ASGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/5.2/howto/deployment/asgi/
"""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings.local')

django_application = get_asgi_application()

from apps.observability.host_socket import host_socket


async def application(scope, receive, send):
    if scope["type"] == "websocket":
        await host_socket(scope, receive, send)
    else:
        await django_application(scope, receive, send)
