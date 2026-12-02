"""Moderation API: the queue, one event, the actions and the audit trail (moderators only).

Everyone outside the Moderator and Admin roles gets HTTP 403 (FR-02).
"""
from __future__ import annotations

from functools import wraps

from django.db.models import Prefetch, Q, TextField
from django.db.models.functions import Cast
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.request import Request
from rest_framework.response import Response

from accounts.permissions import IsModerator
from events.diseases import disease_names
from events.models import Event, EventSource

from . import services
from .models import DuplicateCandidate
from .serializers import (
    ActionSerializer,
    AuditEntrySerializer,
    DismissSerializer,
    EventDetailSerializer,
    EventEditSerializer,
    EventListSerializer,
    MergeSerializer,
    ModerationSummarySerializer,
    RejectSerializer,
)

Status = Event.Status
ACTIVE = (Status.PENDING, Status.ESCALATED)

ORDERINGS = {
    "newest": ("-created_at",),
    "oldest": ("created_at",),
    "date": ("-reference_date", "-created_at"),
    "disease": ("disease", "-created_at"),
    "country": ("country", "district", "-created_at"),
    "cases": ("-confirmed_case_count", "-created_at"),
}


def with_flags_text(queryset):
    """JSON lookups differ between SQLite and PostgreSQL; text matching works on both."""
    return queryset.annotate(flags_text=Cast("flags", output_field=TextField()))


def flagged(queryset):
    return with_flags_text(queryset).exclude(flags_text__in=["[]", ""])


def _handled(view):
    """Turn moderation errors into HTTP responses."""

    @wraps(view)
    def wrapped(self, request, *args, **kwargs):
        try:
            return view(self, request, *args, **kwargs)
        except services.ModerationError as exc:
            return Response({"detail": str(exc)}, status=exc.status_code)
        except (Event.DoesNotExist, DuplicateCandidate.DoesNotExist):
            return Response({"detail": "Not found."}, status=404)

    return wrapped


QUEUE_PARAMETERS = [
    OpenApiParameter("tab", str, enum=["pending", "escalated", "flagged", "all"]),
    OpenApiParameter("status", str, enum=[s.value for s in Status]),
    OpenApiParameter("flag", str, enum=[f.value for f in Event.Flag]),
    OpenApiParameter("disease", str),
    OpenApiParameter("country", str),
    OpenApiParameter("date_from", OpenApiTypes.DATE),
    OpenApiParameter("date_to", OpenApiTypes.DATE),
    OpenApiParameter("q", str, description="Search title, disease, place and summary."),
    OpenApiParameter("ordering", str, enum=list(ORDERINGS)),
]


class ModerationEventViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet,
):
    permission_classes = [IsModerator]
    queryset = Event.objects.all()

    def get_serializer_class(self):
        if self.action == "retrieve":
            return EventDetailSerializer
        return EventListSerializer

    def get_queryset(self):
        queryset = Event.objects.select_related("reviewed_by").prefetch_related(
            Prefetch(
                "sources",
                queryset=EventSource.objects.select_related(
                    "article__source", "article__extraction",
                ),
            ),
        )
        if self.action not in ("list", "next_in_queue"):
            return queryset
        params = self.request.query_params
        tab = params.get("tab", "pending")
        if tab == "pending":
            queryset = queryset.filter(status=Status.PENDING)
        elif tab == "escalated":
            queryset = queryset.filter(status=Status.ESCALATED)
        elif tab == "flagged":
            queryset = flagged(queryset.filter(status__in=ACTIVE))
        if params.get("status"):
            queryset = queryset.filter(status=params["status"])
        if params.get("flag"):
            queryset = with_flags_text(queryset).filter(
                flags_text__contains=f'"{params["flag"]}"',
            )
        if params.get("disease"):
            queryset = queryset.filter(disease__iexact=params["disease"])
        if params.get("country"):
            queryset = queryset.filter(country__iexact=params["country"])
        if params.get("date_from"):
            queryset = queryset.filter(reference_date__gte=params["date_from"])
        if params.get("date_to"):
            queryset = queryset.filter(reference_date__lte=params["date_to"])
        if params.get("q"):
            term = params["q"].strip()
            queryset = queryset.filter(
                Q(title__icontains=term) | Q(disease__icontains=term)
                | Q(disease_as_extracted__icontains=term) | Q(country__icontains=term)
                | Q(division__icontains=term) | Q(district__icontains=term)
                | Q(village__icontains=term) | Q(summary__icontains=term)
            )
        return queryset.order_by(*ORDERINGS.get(params.get("ordering", ""), ("-created_at",)))

    @extend_schema(parameters=QUEUE_PARAMETERS)
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def _detail(self, event_id: int) -> Response:
        event = self.get_queryset().get(pk=event_id)
        return Response(EventDetailSerializer(event).data)

    @extend_schema(request=EventEditSerializer, responses=EventDetailSerializer)
    @_handled
    def partial_update(self, request: Request, pk=None) -> Response:
        get_object_or_404(Event, pk=pk)
        serializer = EventEditSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        version = data.pop("version", None)
        if version is None:
            return Response({"version": ["This field is required."]}, status=400)
        note = data.pop("note", "")
        services.edit(int(pk), request.user, data, version=version, note=note)
        return self._detail(pk)

    @extend_schema(request=ActionSerializer, responses=EventDetailSerializer)
    @action(detail=True, methods=["post"])
    @_handled
    def approve(self, request: Request, pk=None) -> Response:
        data = self._valid(ActionSerializer, request)
        services.approve(int(pk), request.user, version=data["version"], note=data["note"])
        return self._detail(pk)

    @extend_schema(request=RejectSerializer, responses=EventDetailSerializer)
    @action(detail=True, methods=["post"])
    @_handled
    def reject(self, request: Request, pk=None) -> Response:
        data = self._valid(RejectSerializer, request)
        services.reject(int(pk), request.user, version=data["version"], reason=data["reason"])
        return self._detail(pk)

    @extend_schema(request=ActionSerializer, responses=EventDetailSerializer)
    @action(detail=True, methods=["post"])
    @_handled
    def escalate(self, request: Request, pk=None) -> Response:
        data = self._valid(ActionSerializer, request)
        services.escalate(int(pk), request.user, version=data["version"], note=data["note"])
        return self._detail(pk)

    @extend_schema(request=ActionSerializer, responses=EventDetailSerializer)
    @action(detail=True, methods=["post"])
    @_handled
    def reopen(self, request: Request, pk=None) -> Response:
        data = self._valid(ActionSerializer, request)
        services.reopen(int(pk), request.user, version=data["version"], note=data["note"])
        return self._detail(pk)

    @extend_schema(request=MergeSerializer, responses=EventDetailSerializer)
    @action(detail=True, methods=["post"])
    @_handled
    def merge(self, request: Request, pk=None) -> Response:
        data = self._valid(MergeSerializer, request)
        kept = services.merge(
            int(pk), request.user, into=data["into"], version=data["version"],
            take_fields=data["take_fields"], note=data["note"],
        )
        return self._detail(kept.pk)

    @extend_schema(responses=AuditEntrySerializer(many=True))
    @action(detail=True, methods=["get"], pagination_class=None)
    def audit(self, request: Request, pk=None) -> Response:
        event = get_object_or_404(Event, pk=pk)
        return Response(AuditEntrySerializer(event.audit_entries.all(), many=True).data)

    @extend_schema(
        parameters=[OpenApiParameter("tab", str), *QUEUE_PARAMETERS[1:]],
        responses={200: {"type": "object", "properties": {"id": {"type": "integer",
                                                                    "nullable": True}}}},
    )
    @action(detail=True, methods=["get"], url_path="next")
    def next_in_queue(self, request: Request, pk=None) -> Response:
        """The event after this one in the same queue view, for "approve and go to next"."""
        ids = list(self.get_queryset().values_list("pk", flat=True))
        current = int(pk)
        following = None
        if current in ids:
            index = ids.index(current)
            following = ids[index + 1] if index + 1 < len(ids) else None
        elif ids:
            following = ids[0]
        return Response({"id": following})

    @staticmethod
    def _valid(serializer_class, request: Request) -> dict:
        serializer = serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data


@extend_schema(request=DismissSerializer, responses={204: None})
@api_view(["POST"])
@permission_classes([IsModerator])
def dismiss_duplicate(request: Request, pk: int) -> Response:
    serializer = DismissSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        services.dismiss_duplicate(pk, request.user, note=serializer.validated_data["note"])
    except services.ModerationError as exc:
        return Response({"detail": str(exc)}, status=exc.status_code)
    except DuplicateCandidate.DoesNotExist:
        return Response({"detail": "Not found."}, status=404)
    return Response(status=204)


@extend_schema(responses=ModerationSummarySerializer)
@api_view(["GET"])
@permission_classes([IsModerator])
def summary(request: Request) -> Response:
    """Counts for the queue tabs and the badge in the top bar (FR-16 in-app notification)."""
    active = Event.objects.filter(status__in=ACTIVE)
    return Response({
        "pending": Event.objects.filter(status=Status.PENDING).count(),
        "escalated": Event.objects.filter(status=Status.ESCALATED).count(),
        "flagged": flagged(active).count(),
        # Only pairs a moderator can still act on: at least one side not yet decided.
        "duplicates": DuplicateCandidate.objects.filter(
            Q(event__status__in=ACTIVE) | Q(candidate__status__in=ACTIVE),
            status=DuplicateCandidate.Status.OPEN,
        ).count(),
    })


@extend_schema(responses={200: {"type": "array", "items": {"type": "string"}}})
@api_view(["GET"])
@permission_classes([IsModerator])
def diseases(request: Request) -> Response:
    """Canonical disease names a moderator can pick from."""
    return Response(disease_names())
