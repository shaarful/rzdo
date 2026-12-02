"""Audit what the system does to events, and look for duplicates of new ones."""
from __future__ import annotations

from django.dispatch import receiver

from events import signals
from events.models import Event

from .duplicates import open_candidates
from .models import AuditEntry, DuplicateCandidate
from .services import _close_candidate, detect_duplicates, record

Action = AuditEntry.Action


@receiver(signals.event_created, dispatch_uid="moderation.event_created")
def on_created(sender, event: Event, **kwargs) -> None:
    record(event, Action.CREATED, note=f"From article {event.primary_source().article_id}.")
    detect_duplicates(event)


@receiver(signals.event_refreshed, dispatch_uid="moderation.event_refreshed")
def on_refreshed(sender, event: Event, changes: dict, **kwargs) -> None:
    record(event, Action.REFRESHED, changes=changes)
    detect_duplicates(event)


@receiver(signals.event_source_updated, dispatch_uid="moderation.event_source_updated")
def on_source_updated(sender, event: Event, **kwargs) -> None:
    record(
        event, Action.SOURCE_UPDATED,
        note="The article was extracted again. The event was kept as reviewed; compare it "
             "with the article.",
    )


@receiver(signals.event_withdrawn, dispatch_uid="moderation.event_withdrawn")
def on_withdrawn(sender, event: Event, **kwargs) -> None:
    for candidate in open_candidates(event):
        _close_candidate(candidate, None, DuplicateCandidate.Status.CLOSED)
    record(event, Action.WITHDRAWN, note="A new extraction of the article no longer reports it.")
