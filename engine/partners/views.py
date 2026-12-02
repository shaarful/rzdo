"""Partner access requests and the partner data feeds (JSON and RSS).

Feeds need an approved key, sent as "Authorization: Api-Key <key>" or, for RSS readers,
as ?key=<key>.
"""
from __future__ import annotations

from datetime import datetime

from django.contrib.syndication.views import Feed
from django.core.exceptions import PermissionDenied
from django.utils import timezone
from django.utils.feedgenerator import Rss201rev2Feed
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import authentication, exceptions, generics, serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from accounts.permissions import IsSignedIn
from analytics import queries
from analytics.serializers import PublicEventSerializer
from analytics.views import FILTER_PARAMETERS, public_events
from config import mail

from .models import PartnerAccess, hash_key


def access_for_key(key: str) -> PartnerAccess | None:
    if not key:
        return None
    access = PartnerAccess.objects.select_related("user").filter(
        key_hash=hash_key(key), status=PartnerAccess.Status.APPROVED, user__is_active=True,
    ).first()
    if access is not None:
        PartnerAccess.objects.filter(pk=access.pk).update(last_used_at=timezone.now())
    return access


class PartnerKeyAuthentication(authentication.BaseAuthentication):
    keyword = "Api-Key"

    def authenticate(self, request):
        header = request.META.get("HTTP_AUTHORIZATION", "")
        key = ""
        if header.startswith(self.keyword + " "):
            key = header[len(self.keyword) + 1:].strip()
        elif request.query_params.get("key"):
            key = request.query_params["key"]
        if not key:
            return None
        access = access_for_key(key)
        if access is None:
            raise exceptions.AuthenticationFailed("This API key is not valid or was revoked.")
        return access.user, access

    def authenticate_header(self, request) -> str:
        return self.keyword


class HasPartnerKey(BasePermission):
    def has_permission(self, request, view) -> bool:
        return isinstance(request.auth, PartnerAccess)


class PartnerThrottle(UserRateThrottle):
    scope = "partner"


# --- Requesting access ---------------------------------------------------------------

class AccessSerializer(serializers.ModelSerializer):
    class Meta:
        model = PartnerAccess
        fields = ("organisation", "purpose", "status", "key_prefix", "key_created_at",
                  "last_used_at", "decision_note", "requested_at")
        read_only_fields = ("status", "key_prefix", "key_created_at", "last_used_at",
                            "decision_note", "requested_at")


class AccessView(generics.RetrieveUpdateAPIView):
    """GET: your request and its status. PUT: ask for access (or ask again)."""

    permission_classes = [IsSignedIn]
    serializer_class = AccessSerializer
    http_method_names = ["get", "put"]

    def get_object(self):
        access = PartnerAccess.objects.filter(user=self.request.user).first()
        if access is None:
            raise exceptions.NotFound("No request yet.")
        return access

    def update(self, request, *args, **kwargs):
        access = PartnerAccess.objects.filter(user=request.user).first()
        serializer = AccessSerializer(access, data=request.data)
        serializer.is_valid(raise_exception=True)
        if access is not None and access.status == PartnerAccess.Status.APPROVED:
            serializer.save()  # update the details; the approval stands
        else:
            access = serializer.save(user=request.user, status=PartnerAccess.Status.REQUESTED)
            mail.to_admins(
                f"Partner data access requested by {access.organisation}",
                f"{request.user.email} asks for API and RSS access for {access.organisation}."
                f"\n\nPurpose: {access.purpose}\n\nApprove or reject it in Django admin, "
                "under Partners.",
            )
        return Response(AccessSerializer(serializer.instance).data)


@extend_schema(request=None, responses=inline_serializer("PartnerKey", {
    "key": serializers.CharField(), "prefix": serializers.CharField(),
}))
@api_view(["POST"])
@permission_classes([IsSignedIn])
def create_key(request: Request) -> Response:
    """Create a new key, replacing the old one. It is shown only in this response."""
    access = PartnerAccess.objects.filter(user=request.user,
                                          status=PartnerAccess.Status.APPROVED).first()
    if access is None:
        return Response({"detail": "Your access has not been approved."}, status=403)
    key = access.new_key()
    return Response({"key": key, "prefix": access.key_prefix})


# --- The feeds -----------------------------------------------------------------------

class PartnerEventsView(generics.ListAPIView):
    """Approved events for partner systems, newest change first.

    ?updated_since=<ISO date-time> returns only events changed since then, for syncing.
    """

    authentication_classes = [PartnerKeyAuthentication]
    permission_classes = [HasPartnerKey]
    throttle_classes = [PartnerThrottle]
    serializer_class = PublicEventSerializer

    def get_queryset(self):
        params = self.request.query_params
        events = public_events(queries.EventFilters.from_params(params))
        if params.get("updated_since"):
            try:
                since = datetime.fromisoformat(params["updated_since"])
            except ValueError as exc:
                raise exceptions.ValidationError({"updated_since": "Not an ISO date-time."}) \
                    from exc
            if timezone.is_naive(since):
                since = timezone.make_aware(since)
            events = events.filter(updated_at__gte=since)
        return events.order_by("-updated_at")

    @extend_schema(parameters=[*FILTER_PARAMETERS, OpenApiParameter("updated_since", str)])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class EventsFeed(Feed):
    """RSS 2.0 of the 50 most recently approved events matching the filters."""

    feed_type = Rss201rev2Feed
    title = "RZDO-EWS: approved zoonotic disease events"
    description = "Moderator-approved disease events in South Asia."

    def get_object(self, request):
        if access_for_key(request.GET.get("key", "")) is None:
            raise PermissionDenied("An approved partner key is required (?key=...).")
        return queries.EventFilters.from_params(request.GET)

    def link(self, filters):
        from alerts.digest import console_url

        return console_url("/")

    def items(self, filters):
        return public_events(filters).order_by("-reviewed_at")[:50]

    def item_title(self, event):
        return event.title

    def item_description(self, event):
        counts = (f"Confirmed cases: {event.confirmed_case_count if event.confirmed_case_count is not None else 'not stated'}; "  # noqa: E501
                  f"deaths: {event.fatality_count if event.fatality_count is not None else 'not stated'}.")  # noqa: E501
        return f"{event.summary}\n\n{counts}"

    def item_link(self, event):
        record = event.record()
        return record["source_url"] or self.link(None)

    def item_guid(self, event):
        return f"rzdo-event-{event.pk}"

    item_guid_is_permalink = False

    def item_pubdate(self, event):
        return event.reviewed_at

    def item_updateddate(self, event):
        return event.updated_at

    def item_categories(self, event):
        return [c for c in (event.disease, event.country) if c]
