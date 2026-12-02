"""Protect the administration pages (/admin/, /crawl/, /llm/).

1. Network: with ADMIN_ALLOWED_NETWORKS set (for example the FAO network or VPN ranges),
   requests from anywhere else get HTTP 403.
2. Two-factor sign-in: with ADMIN_REQUIRE_MFA on, Django admin's own username sign-in is
   replaced by allauth's, which asks for the second factor, and staff who have not set up an
   authenticator app are sent to set one up before they can continue.
"""
from __future__ import annotations

import ipaddress
from urllib.parse import urlencode

from django.conf import settings
from django.contrib import messages
from django.http import HttpResponseForbidden, HttpResponseRedirect
from django.urls import reverse

ADMIN_PATHS = ("/admin/", "/crawl/", "/llm/")


def client_ip(request) -> str:
    """The visitor's address. Behind N proxies that each append to X-Forwarded-For, the
    visitor is the Nth address from the right; anything further left could be forged."""
    proxies = getattr(settings, "TRUSTED_PROXY_COUNT", 0)
    forwarded = [
        part.strip() for part in request.META.get("HTTP_X_FORWARDED_FOR", "").split(",")
        if part.strip()
    ]
    if proxies and len(forwarded) >= proxies:
        return forwarded[-proxies]
    return request.META.get("REMOTE_ADDR", "")


def _networks() -> list:
    return [ipaddress.ip_network(n.strip(), strict=False)
            for n in getattr(settings, "ADMIN_ALLOWED_NETWORKS", []) if n.strip()]


def ip_allowed(ip: str) -> bool:
    networks = _networks()
    if not networks:
        return True
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(address in network for network in networks)


def has_authenticator(user) -> bool:
    from allauth.mfa.models import Authenticator

    return Authenticator.objects.filter(user=user, type=Authenticator.Type.TOTP).exists()


class AdminAccessMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path
        if not path.startswith(ADMIN_PATHS):
            return self.get_response(request)

        if not ip_allowed(client_ip(request)):
            return HttpResponseForbidden(
                "The administration pages are only available from the FAO network or VPN.",
                content_type="text/plain",
            )

        if getattr(settings, "ADMIN_REQUIRE_MFA", False):
            if path == reverse("admin:login"):
                # allauth's sign-in asks for the authenticator code; Django admin's does not.
                target = request.GET.get("next") or reverse("admin:index")
                return HttpResponseRedirect(
                    f"{reverse('account_login')}?{urlencode({'next': target})}"
                )
            user = request.user
            if user.is_authenticated and user.is_staff and not has_authenticator(user):
                messages.warning(
                    request,
                    "Administrators must use two-factor sign-in. Set up an authenticator app "
                    "to continue.",
                )
                return HttpResponseRedirect(
                    f"{reverse('mfa_activate_totp')}?{urlencode({'next': request.get_full_path()})}"
                )

        return self.get_response(request)
