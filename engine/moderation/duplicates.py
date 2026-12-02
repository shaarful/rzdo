"""Find events that may be the same occurrence (FR-17).

Two events are suggested as duplicates when they have the same canonical disease, the same
country, the same district (or, when both have coordinates, lie within
MODERATION_DUPLICATE_KM of each other), and dates within MODERATION_DUPLICATE_DAYS. Events
from the same article are never suggested: one article can report several outbreaks.

Distances are worked out in Python until roadmap phase 10 brings PostGIS.
"""
from __future__ import annotations

import math
from datetime import timedelta

from django.conf import settings
from django.db.models import Q

from events.models import Event, EventSource

from .models import DuplicateCandidate

# Events in these statuses can still be duplicates of a new one.
OPEN_STATUSES = (Event.Status.PENDING, Event.Status.ESCALATED, Event.Status.APPROVED)


def window_days() -> int:
    return getattr(settings, "MODERATION_DUPLICATE_DAYS", 7)


def radius_km() -> float:
    return getattr(settings, "MODERATION_DUPLICATE_KM", 25.0)


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance (haversine)."""
    radius = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


def _same(a: str, b: str) -> bool:
    return bool(a) and bool(b) and a.strip().lower() == b.strip().lower()


def compare(event: Event, other: Event) -> tuple[float, list[str]] | None:
    """(score, reasons) when the two events may be the same occurrence, else None."""
    if not (_same(event.disease, other.disease) and _same(event.country, other.country)):
        return None
    if event.reference_date is None or other.reference_date is None:
        return None
    days = abs((event.reference_date - other.reference_date).days)
    if days > window_days():
        return None

    reasons = ["same disease", "same country"]
    score = 0.4
    close = False
    if _same(event.district, other.district):
        close = True
        reasons.append("same district")
        score += 0.25
        if _same(event.village, other.village):
            reasons.append("same village")
            score += 0.1
    if None not in (event.latitude, event.longitude, other.latitude, other.longitude):
        km = distance_km(event.latitude, event.longitude, other.latitude, other.longitude)
        if km <= radius_km():
            close = True
            reasons.append(f"{km:.0f} km apart")
            score += 0.15
    if not close:
        return None

    reasons.append("same day" if days == 0 else f"{days} days apart")
    score += 0.2 * (1 - days / max(window_days(), 1))
    return round(min(score, 1.0), 2), reasons


def find_duplicates(event: Event) -> list[DuplicateCandidate]:
    """Record a candidate for every open event that may repeat this one; returns new ones."""
    if event.status not in OPEN_STATUSES or not event.disease or not event.reference_date:
        return []
    window = timedelta(days=window_days())
    same_article = EventSource.objects.filter(
        article_id__in=event.sources.values("article_id"),
    ).values("event_id")
    others = (
        Event.objects.filter(
            status__in=OPEN_STATUSES,
            disease__iexact=event.disease,
            country__iexact=event.country,
            reference_date__range=(event.reference_date - window, event.reference_date + window),
        )
        .exclude(pk=event.pk)
        .exclude(pk__in=same_article)
    )
    known = set()
    for a, b in DuplicateCandidate.objects.filter(
        Q(event=event) | Q(candidate=event),
    ).values_list("event_id", "candidate_id"):
        known.add(b if a == event.pk else a)

    created = []
    for other in others:
        if other.pk in known:
            continue
        found = compare(event, other)
        if found is None:
            continue
        score, reasons = found
        newer, older = (event, other) if event.pk > other.pk else (other, event)
        created.append(DuplicateCandidate.objects.create(
            event=newer, candidate=older, score=score, reasons=reasons,
        ))
    return created


def open_candidates(event: Event):
    return DuplicateCandidate.objects.filter(
        Q(event=event) | Q(candidate=event), status=DuplicateCandidate.Status.OPEN,
    )
