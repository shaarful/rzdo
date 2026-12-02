"""Create and refresh events from the LLM's output, and keep their flags up to date.

Rules when an article is extracted again (docs/m5-moderation-design.md):
- events of that article that are still pending and untouched are refreshed in place from
  the new extraction (or withdrawn when the article no longer reports them);
- events a moderator already edited or decided on are kept as they are and flagged
  source_updated, so a moderator can compare;
- extra events in the new extraction become new pending events.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date

import structlog
from django.conf import settings
from django.db import transaction
from django.db.models import Count

from llm.models import ArticleExtraction, ExtractedEvent
from raw_content.models import RawArticle

from . import signals
from .diseases import _vocabulary, canonical_disease
from .models import Event, EventSource

log = structlog.get_logger(__name__)

Flag = Event.Flag

# Kept until something clears them; every other flag is recomputed from the fields.
STICKY_FLAGS = {Flag.POSSIBLE_DUPLICATE, Flag.SOURCE_UPDATED}
FLAG_ORDER = [flag.value for flag in Flag]

# Statuses an event leaves the workflow in: never refreshed or flagged again.
CLOSED_STATUSES = {Event.Status.MERGED, Event.Status.WITHDRAWN}

_COPIED_FIELDS = (
    "host", "affected_population_size", "country", "division", "district", "village",
    "latitude", "longitude", "location_type", "event_date", "confirmed_case_count",
    "suspected_case_count", "fatality_count", "response_action", "responding_authority",
)


def large_number_threshold() -> int:
    return getattr(settings, "EVENTS_LARGE_NUMBER_THRESHOLD", 1000)


def computed_flags(event: Event, article: RawArticle | None = None) -> set[str]:
    """The flags that follow from the event's fields and its article."""
    flags = set()
    if not event.disease:
        flags.add(Flag.UNKNOWN_DISEASE)
    if not event.country or not (
        event.division or event.district or event.village
        or (event.latitude is not None and event.longitude is not None)
    ):
        flags.add(Flag.NO_LOCATION)
    if not event.event_date and not event.publication_date:
        flags.add(Flag.NO_DATE)
    threshold = large_number_threshold()
    if any(
        (count or 0) > threshold
        for count in (event.confirmed_case_count, event.suspected_case_count,
                      event.fatality_count)
    ):
        flags.add(Flag.LARGE_NUMBERS)
    if article is None and event.pk:
        primary = event.primary_source()
        article = primary.article if primary else None
    if article is not None and (article.metadata or {}).get("body_source") == "eios_snippet":
        flags.add(Flag.SNIPPET_ONLY)
    return {str(flag) for flag in flags}


def ordered(flags) -> list[str]:
    return sorted(set(flags), key=FLAG_ORDER.index)


def refresh_flags(event: Event, article: RawArticle | None = None) -> list[str]:
    """Recompute the field-based flags, keeping the sticky ones. Does not save."""
    sticky = {flag for flag in event.flags if flag in STICKY_FLAGS}
    event.flags = ordered(sticky | computed_flags(event, article))
    return event.flags


def add_flag(event: Event, flag: str) -> bool:
    if flag in event.flags:
        return False
    event.flags = ordered([*event.flags, flag])
    return True


def remove_flag(event: Event, flag: str) -> bool:
    if flag not in event.flags:
        return False
    event.flags = [f for f in event.flags if f != flag]
    return True


def _values(row: ExtractedEvent, vocabulary) -> dict:
    """Event field values from one LLM row (moderated fields only)."""
    record = row.as_record()
    values = {name: getattr(row, name) for name in _COPIED_FIELDS}
    publication = record["publication_date"]
    values.update(
        disease=canonical_disease(row.disease, vocabulary),
        disease_as_extracted=row.disease,
        publication_date=_parse_date(publication),
        summary=row.extraction.summary,
    )
    return values


def _parse_date(value: str | None) -> date | None:
    return date.fromisoformat(value) if value else None


@dataclass
class SyncResult:
    created: list[Event] = field(default_factory=list)
    refreshed: list[Event] = field(default_factory=list)
    withdrawn: list[Event] = field(default_factory=list)
    flagged: list[Event] = field(default_factory=list)


def _create(row: ExtractedEvent, article: RawArticle, vocabulary) -> Event:
    event = Event(**_values(row, vocabulary), llm_original=row.as_record())
    refresh_flags(event, article)
    event.reference_date = event.event_date or event.publication_date
    event.title = event.make_title()
    event.save()
    EventSource.objects.create(event=event, article=article, extracted_event=row, is_primary=True)
    signals.event_created.send(sender=Event, event=event)
    return event


def _refresh(event: Event, row: ExtractedEvent, article: RawArticle, vocabulary) -> dict:
    """Update an untouched pending event from a new LLM row; returns the changes."""
    changes = {}
    for name, value in _values(row, vocabulary).items():
        old = getattr(event, name)
        if old != value:
            changes[name] = [old, value]
            setattr(event, name, value)
    event.llm_original = row.as_record()
    old_flags = list(event.flags)
    refresh_flags(event, article)
    if event.flags != old_flags:
        changes["flags"] = [old_flags, event.flags]
    event.reference_date = event.event_date or event.publication_date
    event.title = event.make_title()
    if changes:
        event.version += 1
    event.save()
    EventSource.objects.filter(event=event, article=article).update(extracted_event=row)
    return changes


def sync_extraction(extraction: ArticleExtraction) -> SyncResult:
    """Bring the article's events in line with its latest extraction."""
    article = extraction.article
    rows: list[ExtractedEvent] = []
    if extraction.status == ArticleExtraction.Status.COMPLETED and extraction.is_disease_event:
        rows = list(extraction.events.select_related("extraction__article").order_by("id"))
    vocabulary = _vocabulary()
    result = SyncResult()

    with transaction.atomic():
        linked_ids = EventSource.objects.filter(article=article).values("event_id")
        linked = list(
            Event.objects.select_for_update()
            .filter(pk__in=linked_ids)
            .exclude(status__in=CLOSED_STATUSES)
            .order_by("pk")
        )
        single_source = set(
            EventSource.objects.filter(event__in=linked)
            .values("event_id")
            .annotate(n=Count("id"))
            .filter(n=1)
            .values_list("event_id", flat=True)
        )

        for index, event in enumerate(linked):
            row = rows[index] if index < len(rows) else None
            untouched = not event.is_touched and event.pk in single_source
            if untouched and row is not None:
                changes = _refresh(event, row, article, vocabulary)
                if changes:
                    result.refreshed.append(event)
                    signals.event_refreshed.send(sender=Event, event=event, changes=changes)
            elif untouched:
                event.status = Event.Status.WITHDRAWN
                event.version += 1
                event.save(update_fields=["status", "version", "updated_at"])
                result.withdrawn.append(event)
                signals.event_withdrawn.send(sender=Event, event=event)
            else:
                if row is not None:
                    EventSource.objects.filter(event=event, article=article).update(
                        extracted_event=row,
                    )
                if add_flag(event, Flag.SOURCE_UPDATED):
                    event.version += 1
                    event.save(update_fields=["flags", "version", "updated_at"])
                result.flagged.append(event)
                signals.event_source_updated.send(sender=Event, event=event)

        for row in rows[len(linked):]:
            result.created.append(_create(row, article, vocabulary))

    log.info(
        "events.synced",
        article_id=article.pk,
        created=len(result.created),
        refreshed=len(result.refreshed),
        withdrawn=len(result.withdrawn),
        flagged=len(result.flagged),
    )
    return result
