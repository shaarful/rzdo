"""Public dashboard API (FR-11 to FR-14). Open to everyone; reads approved events only.

All endpoints take the same filters (FR-13): disease, host, country, division, district,
location_type, source_type (each repeatable or comma-separated), date_from, date_to, q.
"""
from __future__ import annotations

import csv
import hashlib
import json

from django.conf import settings
from django.core.cache import cache
from django.db.models import Prefetch
from django.http import HttpResponse, StreamingHttpResponse
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response

from events.models import EventSource

from . import queries
from .serializers import (
    DashboardSummarySerializer,
    EpiCurveSerializer,
    FilterOptionsSerializer,
    MapPointSerializer,
    PublicEventSerializer,
)

FILTER_PARAMETERS = [
    *[
        OpenApiParameter(name, str, many=True, explode=True)
        for name in ("disease", "host", "country", "division", "district", "location_type",
                     "source_type")
    ],
    OpenApiParameter("date_from", OpenApiTypes.DATE),
    OpenApiParameter("date_to", OpenApiTypes.DATE),
    OpenApiParameter("q", str),
]

EXPORT_COLUMNS = [
    "event_id", "title", "reference_date", "disease_name", "host", "affected_population_size",
    "country", "division", "district", "village", "latitude", "longitude", "location_type",
    "event_date", "publication_date", "confirmed_case_count", "suspected_case_count",
    "fatality_count", "source_url", "source_name", "source_type", "source_language",
    "reporter_author", "author_affiliation", "corroborating_sources_count", "response_action",
    "responding_authority", "summary",
]


def cached(request, name: str, compute):
    """Keep a computed answer for ANALYTICS_CACHE_SECONDS, keyed by the query string.

    Approved events reach the dashboard within that time; the speed targets (map in 3 s,
    epi curve in 2 s) hold however busy the dashboard is.
    """
    seconds = settings.ANALYTICS_CACHE_SECONDS
    if not seconds:
        return compute()
    query = request.META.get("QUERY_STRING", "")
    key = f"analytics:{name}:{hashlib.sha256(query.encode()).hexdigest()}"
    value = cache.get(key)
    if value is None:
        value = compute()
        cache.set(key, value, seconds)
    return value


def public_events(filters: queries.EventFilters):
    return queries.approved_events(filters).prefetch_related(
        Prefetch(
            "sources",
            queryset=EventSource.objects.select_related("article__source", "article__extraction"),
        ),
    )


class EventListView(generics.ListAPIView):
    """Approved events, newest first, for the dashboard's event list."""

    permission_classes = [AllowAny]
    serializer_class = PublicEventSerializer

    def get_queryset(self):
        filters = queries.EventFilters.from_params(self.request.query_params)
        ordering = self.request.query_params.get("ordering", "date")
        order = {
            "date": ("-reference_date", "-id"),
            "cases": ("-confirmed_case_count", "-reference_date"),
            "deaths": ("-fatality_count", "-reference_date"),
            "updated": ("-updated_at",),
        }.get(ordering, ("-reference_date", "-id"))
        return public_events(filters).order_by(*order)

    @extend_schema(parameters=[*FILTER_PARAMETERS, OpenApiParameter(
        "ordering", str, enum=["date", "cases", "deaths", "updated"])])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class EventDetailView(generics.RetrieveAPIView):
    permission_classes = [AllowAny]
    serializer_class = PublicEventSerializer

    def get_queryset(self):
        return public_events(queries.EventFilters())


@extend_schema(parameters=FILTER_PARAMETERS, responses=DashboardSummarySerializer)
@api_view(["GET"])
@permission_classes([AllowAny])
def summary(request: Request) -> Response:
    filters = queries.EventFilters.from_params(request.query_params)
    return Response(cached(request, "summary",
                           lambda: DashboardSummarySerializer(queries.summary(filters)).data))


@extend_schema(
    parameters=[*FILTER_PARAMETERS,
                OpenApiParameter("interval", str, enum=["day", "week", "month"])],
    responses=EpiCurveSerializer,
)
@api_view(["GET"])
@permission_classes([AllowAny])
def epi_curve(request: Request) -> Response:
    filters = queries.EventFilters.from_params(request.query_params)
    interval = request.query_params.get("interval", "week")
    return Response(cached(request, "epicurve", lambda: EpiCurveSerializer(
        queries.epi_curve(filters, interval)).data))


@extend_schema(parameters=FILTER_PARAMETERS, responses=MapPointSerializer(many=True))
@api_view(["GET"])
@permission_classes([AllowAny])
def map_points(request: Request) -> Response:
    filters = queries.EventFilters.from_params(request.query_params)
    return Response(cached(request, "map", lambda: MapPointSerializer(
        queries.map_points(filters), many=True).data))


@extend_schema(responses=FilterOptionsSerializer)
@api_view(["GET"])
@permission_classes([AllowAny])
def filter_options(request: Request) -> Response:
    return Response(cached(request, "options",
                           lambda: FilterOptionsSerializer(queries.filter_options()).data))


def _export_rows(filters: queries.EventFilters):
    for event in public_events(filters).order_by("-reference_date", "-id").iterator(
        chunk_size=500,
    ):
        record = event.record()
        yield {
            "event_id": event.pk,
            "title": event.title,
            "reference_date": event.reference_date.isoformat() if event.reference_date else None,
            **record,
            "summary": event.summary,
        }


class _Echo:
    def write(self, value):
        return value


def _filename(extension: str) -> str:
    return f"rzdo-events-{timezone.localdate():%Y%m%d}.{extension}"


def export_csv(request) -> StreamingHttpResponse:
    """FR-14: the filtered approved events as a CSV file."""
    filters = queries.EventFilters.from_params(request.GET)
    writer = csv.DictWriter(_Echo(), fieldnames=EXPORT_COLUMNS, extrasaction="ignore")

    def rows():
        yield "﻿"  # lets Excel read non-English place names correctly
        yield writer.writeheader()
        for row in _export_rows(filters):
            yield writer.writerow({k: ("" if v is None else v) for k, v in row.items()})

    response = StreamingHttpResponse(rows(), content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="{_filename("csv")}"'
    return response


def export_json(request) -> HttpResponse:
    """The filtered approved events as JSON (General User Guide: CSV and JSON export)."""
    filters = queries.EventFilters.from_params(request.GET)
    data = {
        "generated_at": timezone.now().isoformat(),
        "filters": filters.as_params(),
        "events": list(_export_rows(filters)),
    }
    response = HttpResponse(
        json.dumps(data, ensure_ascii=False, indent=1), content_type="application/json",
    )
    response["Content-Disposition"] = f'attachment; filename="{_filename("json")}"'
    return response

