"""Queries over approved events, shared by the dashboard API, reports and the newsletter.

Only approved events are ever read here: nothing unmoderated reaches the public.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta

from django.db.models import Count, Max, Min, Q, QuerySet, Sum
from django.db.models.functions import Coalesce, TruncDay, TruncMonth, TruncWeek

from events.models import Event

INTERVALS = {"day": TruncDay, "week": TruncWeek, "month": TruncMonth}


@dataclass
class EventFilters:
    """The dashboard filters of FR-13. Empty lists and None mean "any"."""

    diseases: list[str] = field(default_factory=list)
    hosts: list[str] = field(default_factory=list)
    countries: list[str] = field(default_factory=list)
    divisions: list[str] = field(default_factory=list)
    districts: list[str] = field(default_factory=list)
    location_types: list[str] = field(default_factory=list)
    source_types: list[str] = field(default_factory=list)
    date_from: date | None = None
    date_to: date | None = None
    q: str = ""

    @classmethod
    def from_params(cls, params) -> EventFilters:
        """From query parameters: repeated (?disease=a&disease=b) or comma-separated."""

        def many(name: str) -> list[str]:
            values = params.getlist(name) if hasattr(params, "getlist") else params.get(name, [])
            if isinstance(values, str):
                values = [values]
            out = []
            for value in values:
                out.extend(v.strip() for v in str(value).split(",") if v.strip())
            return out

        def day(name: str) -> date | None:
            value = params.get(name)
            try:
                return date.fromisoformat(value) if value else None
            except ValueError:
                return None

        return cls(
            diseases=many("disease"),
            hosts=many("host"),
            countries=many("country"),
            divisions=many("division"),
            districts=many("district"),
            location_types=many("location_type"),
            source_types=many("source_type"),
            date_from=day("date_from"),
            date_to=day("date_to"),
            q=(params.get("q") or "").strip(),
        )

    def as_params(self) -> dict:
        """Back to query parameters (for links in reports and emails)."""
        params = {
            "disease": self.diseases, "host": self.hosts, "country": self.countries,
            "division": self.divisions, "district": self.districts,
            "location_type": self.location_types, "source_type": self.source_types,
            "date_from": self.date_from.isoformat() if self.date_from else None,
            "date_to": self.date_to.isoformat() if self.date_to else None,
            "q": self.q or None,
        }
        return {key: value for key, value in params.items() if value}


def _any_of(field_name: str, values: list[str]) -> Q:
    query = Q()
    for value in values:
        query |= Q(**{f"{field_name}__iexact": value})
    return query


def approved_events(filters: EventFilters | None = None) -> QuerySet[Event]:
    """Approved events matching the filters."""
    events = Event.objects.filter(status=Event.Status.APPROVED)
    if filters is None:
        return events
    for field_name, values in (
        ("disease", filters.diseases),
        ("host", filters.hosts),
        ("country", filters.countries),
        ("division", filters.divisions),
        ("district", filters.districts),
        ("location_type", filters.location_types),
    ):
        if values:
            events = events.filter(_any_of(field_name, values))
    if filters.source_types:
        events = events.filter(
            pk__in=Event.objects.filter(
                _any_of("sources__article__source_type", filters.source_types),
            ).values("pk"),
        )
    if filters.date_from:
        events = events.filter(reference_date__gte=filters.date_from)
    if filters.date_to:
        events = events.filter(reference_date__lte=filters.date_to)
    if filters.q:
        term = filters.q
        events = events.filter(
            Q(title__icontains=term) | Q(summary__icontains=term)
            | Q(district__icontains=term) | Q(village__icontains=term)
        )
    return events


def _counts(events: QuerySet[Event]) -> dict:
    totals = events.aggregate(
        events=Count("id"),
        confirmed=Coalesce(Sum("confirmed_case_count"), 0),
        suspected=Coalesce(Sum("suspected_case_count"), 0),
        deaths=Coalesce(Sum("fatality_count"), 0),
    )
    return totals


def summary(filters: EventFilters) -> dict:
    """Totals, plus counts by disease, country and district (FR-11 partly, FR-13)."""
    events = approved_events(filters)

    def grouped(*fields: str, limit: int | None = None) -> list[dict]:
        rows = (
            events.exclude(**{fields[-1]: ""})
            .values(*fields)
            .annotate(
                events=Count("id"),
                confirmed=Coalesce(Sum("confirmed_case_count"), 0),
                deaths=Coalesce(Sum("fatality_count"), 0),
            )
            .order_by("-events", *fields)
        )
        return list(rows[:limit] if limit else rows)

    totals = _counts(events)
    totals["countries"] = events.exclude(country="").values("country").distinct().count()
    return {
        "totals": totals,
        "by_disease": grouped("disease"),
        "by_country": grouped("country"),
        "by_district": grouped("country", "district", limit=50),
        "by_host": grouped("host", limit=20),
        "undated": events.filter(reference_date__isnull=True).count(),
    }


def epi_curve(filters: EventFilters, interval: str = "week") -> dict:
    """Events and case counts per period and disease (FR-12).

    Every period between the first and last is present, with zeros where nothing was
    reported, so the chart's time axis has no gaps.
    """
    trunc = INTERVALS.get(interval, TruncWeek)
    rows = (
        approved_events(filters)
        .exclude(reference_date__isnull=True)
        .annotate(period=trunc("reference_date"))
        .values("period", "disease")
        .annotate(
            events=Count("id"),
            confirmed=Coalesce(Sum("confirmed_case_count"), 0),
            suspected=Coalesce(Sum("suspected_case_count"), 0),
            deaths=Coalesce(Sum("fatality_count"), 0),
        )
        .order_by("period", "disease")
    )
    points = []
    for row in rows:
        period = row["period"]
        if hasattr(period, "date"):
            period = period.date()
        points.append({**row, "period": period})

    periods = _all_periods(
        [p["period"] for p in points], interval, filters.date_from, filters.date_to,
    )
    return {
        "interval": interval if interval in INTERVALS else "week",
        "periods": periods,
        "diseases": sorted({p["disease"] for p in points}),
        "points": points,
    }


def _period_start(day: date, interval: str) -> date:
    if interval == "day":
        return day
    if interval == "month":
        return day.replace(day=1)
    return day - timedelta(days=day.weekday())


def _next_period(day: date, interval: str) -> date:
    if interval == "day":
        return day + timedelta(days=1)
    if interval == "month":
        return (day.replace(day=28) + timedelta(days=4)).replace(day=1)
    return day + timedelta(days=7)


def _all_periods(found: list[date], interval: str, start: date | None,
                 end: date | None) -> list[date]:
    if not found and not (start and end):
        return []
    first = _period_start(start or min(found), interval)
    last = _period_start(end or max(found), interval)
    if found:
        first = min(first, min(found))
        last = max(last, max(found))
    periods, current = [], first
    while current <= last and len(periods) < 2000:
        periods.append(current)
        current = _next_period(current, interval)
    return periods


def map_points(filters: EventFilters) -> list[dict]:
    """Approved events with coordinates (FR-11 markers; choropleth comes in phase 10)."""
    return list(
        approved_events(filters)
        .exclude(latitude__isnull=True)
        .exclude(longitude__isnull=True)
        .values(
            "id", "title", "disease", "country", "district", "latitude", "longitude",
            "reference_date", "confirmed_case_count", "fatality_count",
        )
        .order_by("-reference_date")[:5000]
    )


def filter_options() -> dict:
    """Values that occur among approved events, for the dashboard's filter lists."""
    events = approved_events()

    def distinct(name: str) -> list[str]:
        return sorted(
            {v for v in events.exclude(**{name: ""}).values_list(name, flat=True).distinct()},
            key=str.lower,
        )

    districts: dict[str, list[str]] = {}
    for country, district in (
        events.exclude(district="").values_list("country", "district").distinct()
    ):
        districts.setdefault(country, []).append(district)
    source_types = sorted(
        set(
            events.exclude(sources__article__source_type="")
            .values_list("sources__article__source_type", flat=True)
            .distinct()
        )
    )
    bounds = _date_bounds(events)
    return {
        "diseases": distinct("disease"),
        "hosts": distinct("host"),
        "countries": distinct("country"),
        "districts": {
            country: sorted(names, key=str.lower) for country, names in districts.items()
        },
        "location_types": [
            {"value": value, "label": label}
            for value, label in Event.LocationType.choices
        ],
        "source_types": source_types,
        "first_date": bounds[0],
        "last_date": bounds[1],
    }


def _date_bounds(events: QuerySet[Event]) -> tuple[date | None, date | None]:
    bounds = events.aggregate(first=Min("reference_date"), last=Max("reference_date"))
    return bounds["first"], bounds["last"]
