"""Moderation actions (FR-17, FR-18). Each writes its audit entry in the same transaction (FR-19).

Workflow (docs/m5-moderation-design.md):

    pending   → approve / reject / escalate / merge        Moderator
    escalated → approve / reject / merge                   Admin (decided 2 Dec 2026)
    approved, rejected → reopen (back to pending)          Admin
    any open status → edit fields                          Moderator

Every call passes the event's `version` as the client last saw it; if someone else saved in
between, ConflictError is raised and nothing changes.
"""
from __future__ import annotations

from datetime import date

from django.db import transaction
from django.utils import timezone

from accounts.roles import ADMIN, MODERATOR, has_role
from events.diseases import disease_names
from events.models import Event, EventSource
from events.services import CLOSED_STATUSES, add_flag, refresh_flags, remove_flag

from .duplicates import find_duplicates, open_candidates
from .models import AuditEntry, DuplicateCandidate

Status = Event.Status
Action = AuditEntry.Action
Flag = Event.Flag


class ModerationError(Exception):
    """Base class; the API turns these into HTTP errors."""

    status_code = 400


class TransitionError(ModerationError):
    """The action is not possible from the event's current status."""


class ConflictError(ModerationError):
    """Someone else changed the event since the client loaded it."""

    status_code = 409


class NotAllowed(ModerationError):
    """The user's role does not allow this action (FR-02)."""

    status_code = 403


def actor_label(user) -> str:
    if user is None or not user.is_authenticated:
        return ""
    return user.email or user.get_username()


def record(event: Event, action: str, *, actor=None, changes=None, note: str = "") -> AuditEntry:
    return AuditEntry.objects.create(
        event=event,
        actor=actor if actor is not None and actor.is_authenticated else None,
        actor_label=actor_label(actor),
        action=action,
        changes=_jsonable(changes or {}),
        note=note,
    )


def _jsonable(changes: dict) -> dict:
    def plain(value):
        if isinstance(value, date):
            return value.isoformat()
        if isinstance(value, list):
            return [plain(v) for v in value]
        return value

    return {name: [plain(old), plain(new)] for name, (old, new) in changes.items()}


def _lock(event_id: int, version: int | None) -> Event:
    event = Event.objects.select_for_update().get(pk=event_id)
    if version is not None and int(version) != event.version:
        raise ConflictError(
            "Someone else changed this event after you opened it. Reload it to see their "
            "changes, then try again."
        )
    return event


def _require(user, role: str, what: str) -> None:
    if not has_role(user, role):
        raise NotAllowed(f"Only the {role} role can {what}.")


def _decide(event: Event, user, status: str, note: str) -> None:
    event.status = status
    event.reviewed_by = user
    event.reviewed_at = timezone.now()
    event.review_note = note
    event.version += 1
    event.save()


def sync_duplicate_flag(event: Event) -> bool:
    """Set or clear possible_duplicate from the open candidates; True if it changed."""
    if open_candidates(event).exists() and event.status not in CLOSED_STATUSES:
        return add_flag(event, Flag.POSSIBLE_DUPLICATE)
    return remove_flag(event, Flag.POSSIBLE_DUPLICATE)


def detect_duplicates(event: Event) -> list[DuplicateCandidate]:
    """Suggest duplicates for this event, flag both sides and log the suggestion."""
    found = find_duplicates(event)
    for candidate in found:
        for side in (candidate.event, candidate.candidate):
            if sync_duplicate_flag(side):
                side.save(update_fields=["flags", "updated_at"])
            other = candidate.other(side)
            record(
                side, Action.DUPLICATE_SUGGESTED,
                changes={"duplicate_of": [None, other.pk]},
                note=f"Score {candidate.score:.2f}: {', '.join(candidate.reasons)}.",
            )
    return found


# --- Editing ---------------------------------------------------------------------------

_DATE_FIELDS = {"event_date", "publication_date"}


def edit(event_id: int, user, values: dict, *, version: int | None, note: str = "") -> Event:
    """Change event fields. Allowed on any event still in the workflow."""
    _require(user, MODERATOR, "edit events")
    unknown = set(values) - set(Event.EDITABLE_FIELDS)
    if unknown:
        raise ModerationError(f"These fields cannot be edited: {', '.join(sorted(unknown))}.")
    disease = values.get("disease")
    if disease and disease not in disease_names():
        raise ModerationError(
            f"“{disease}” is not in the disease list. Pick one of its names, or ask an "
            "administrator to add it."
        )
    with transaction.atomic():
        event = _lock(event_id, version)
        if event.status in CLOSED_STATUSES:
            raise TransitionError(f"A {event.get_status_display().lower()} event cannot be edited.")
        changes = {}
        for name, value in values.items():
            if name in _DATE_FIELDS and isinstance(value, str):
                value = date.fromisoformat(value) if value else None
            if value is None and not Event._meta.get_field(name).null:
                value = ""
            old = getattr(event, name)
            if old != value:
                changes[name] = [old, value]
                setattr(event, name, value)
        if not changes:
            return event
        event.edited_fields = sorted(set(event.edited_fields) | set(changes))
        refresh_flags(event)
        event.reference_date = event.event_date or event.publication_date
        event.title = event.make_title()
        event.version += 1
        event.save()
        record(event, Action.EDITED, actor=user, changes=changes, note=note)
        if {"disease", "country", "district", "village", "latitude", "longitude",
                "event_date", "publication_date"} & set(changes):
            detect_duplicates(event)
            event.refresh_from_db()
    return event


# --- Decisions -------------------------------------------------------------------------

def approve(event_id: int, user, *, version: int | None, note: str = "") -> Event:
    with transaction.atomic():
        event = _lock(event_id, version)
        if event.status == Status.PENDING:
            _require(user, MODERATOR, "approve events")
        elif event.status == Status.ESCALATED:
            _require(user, ADMIN, "decide on escalated events")
        else:
            raise TransitionError(f"Only pending or escalated events can be approved, not "
                                  f"{event.get_status_display().lower()} ones.")
        if not event.disease:
            raise TransitionError("Pick the disease from the disease list before approving.")
        old = event.status
        _decide(event, user, Status.APPROVED, note)
        record(event, Action.APPROVED, actor=user, changes={"status": [old, event.status]},
               note=note)
    return event


def reject(event_id: int, user, *, version: int | None, reason: str) -> Event:
    if not reason.strip():
        raise ModerationError("Give a reason for rejecting the event.")
    with transaction.atomic():
        event = _lock(event_id, version)
        if event.status == Status.PENDING:
            _require(user, MODERATOR, "reject events")
        elif event.status == Status.ESCALATED:
            _require(user, ADMIN, "decide on escalated events")
        else:
            raise TransitionError(f"Only pending or escalated events can be rejected, not "
                                  f"{event.get_status_display().lower()} ones.")
        old = event.status
        _decide(event, user, Status.REJECTED, reason)
        for candidate in open_candidates(event):
            _close_candidate(candidate, user, DuplicateCandidate.Status.CLOSED)
        record(event, Action.REJECTED, actor=user, changes={"status": [old, event.status]},
               note=reason)
    return event


def escalate(event_id: int, user, *, version: int | None, note: str) -> Event:
    if not note.strip():
        raise ModerationError("Say why the event is being escalated.")
    _require(user, MODERATOR, "escalate events")
    with transaction.atomic():
        event = _lock(event_id, version)
        if event.status != Status.PENDING:
            raise TransitionError("Only pending events can be escalated.")
        _decide(event, user, Status.ESCALATED, note)
        record(event, Action.ESCALATED, actor=user,
               changes={"status": [Status.PENDING, Status.ESCALATED]}, note=note)
    return event


def reopen(event_id: int, user, *, version: int | None, note: str) -> Event:
    if not note.strip():
        raise ModerationError("Say why the event is being reopened.")
    _require(user, ADMIN, "reopen events")
    with transaction.atomic():
        event = _lock(event_id, version)
        if event.status not in (Status.APPROVED, Status.REJECTED):
            raise TransitionError("Only approved or rejected events can be reopened.")
        old = event.status
        _decide(event, user, Status.PENDING, note)
        record(event, Action.REOPENED, actor=user, changes={"status": [old, Status.PENDING]},
               note=note)
        detect_duplicates(event)
        event.refresh_from_db()
    return event


# --- Duplicates ------------------------------------------------------------------------

def _close_candidate(candidate: DuplicateCandidate, user, status: str) -> None:
    candidate.status = status
    candidate.decided_by = user if user is not None and user.is_authenticated else None
    candidate.decided_at = timezone.now()
    candidate.save(update_fields=["status", "decided_by", "decided_at"])
    for side in (candidate.event, candidate.candidate):
        side.refresh_from_db()
        if sync_duplicate_flag(side):
            side.save(update_fields=["flags", "updated_at"])


def dismiss_duplicate(candidate_id: int, user, *, note: str = "") -> DuplicateCandidate:
    _require(user, MODERATOR, "decide on duplicates")
    with transaction.atomic():
        candidate = DuplicateCandidate.objects.select_for_update().get(pk=candidate_id)
        if candidate.status != DuplicateCandidate.Status.OPEN:
            raise TransitionError("This suggestion was already decided.")
        _close_candidate(candidate, user, DuplicateCandidate.Status.DISMISSED)
        for side in (candidate.event, candidate.candidate):
            record(side, Action.DUPLICATE_DISMISSED, actor=user,
                   changes={"not_duplicate_of": [None, candidate.other(side).pk]}, note=note)
    return candidate


MERGEABLE = (Status.PENDING, Status.ESCALATED)
MERGE_TARGETS = (Status.PENDING, Status.ESCALATED, Status.APPROVED)


def merge(
    event_id: int, user, *, into: int, version: int | None, take_fields=(), note: str = "",
) -> Event:
    """Merge this event into `into` and return the kept event.

    `take_fields` lists the fields whose value is copied from this event; every other field
    keeps the kept event's value. The sources move to the kept event, which also counts
    them as corroborating sources.
    """
    _require(user, MODERATOR, "merge events")
    if int(into) == int(event_id):
        raise ModerationError("An event cannot be merged into itself.")
    unknown = set(take_fields) - set(Event.EDITABLE_FIELDS)
    if unknown:
        raise ModerationError(f"These fields cannot be merged: {', '.join(sorted(unknown))}.")
    with transaction.atomic():
        # Lock both in id order so two merges cannot deadlock.
        locked = {
            e.pk: e for e in Event.objects.select_for_update().filter(pk__in=[event_id, into])
            .order_by("pk")
        }
        if len(locked) != 2:
            raise Event.DoesNotExist
        merged, kept = locked[int(event_id)], locked[int(into)]
        if version is not None and int(version) != merged.version:
            raise ConflictError("Someone else changed this event after you opened it.")
        if merged.status not in MERGEABLE:
            raise TransitionError("Only pending or escalated events can be merged.")
        if kept.status not in MERGE_TARGETS:
            raise TransitionError("The event to keep must be pending, escalated or approved.")
        if merged.status == Status.ESCALATED or kept.status == Status.ESCALATED:
            _require(user, ADMIN, "merge escalated events")

        kept_changes = {}
        for name in take_fields:
            old, new = getattr(kept, name), getattr(merged, name)
            if old != new:
                kept_changes[name] = [old, new]
                setattr(kept, name, new)
        moved = list(
            EventSource.objects.filter(event=merged).values_list("article_id", flat=True)
        )
        EventSource.objects.filter(event=merged).update(event=kept, is_primary=False)
        kept_changes["merged_events"] = [None, merged.pk]
        if take_fields:
            kept.edited_fields = sorted(set(kept.edited_fields) | set(take_fields))
        refresh_flags(kept)
        kept.reference_date = kept.event_date or kept.publication_date
        kept.title = kept.make_title()
        kept.version += 1
        kept.save()

        merged_status = merged.status
        merged.merged_into = kept
        _decide(merged, user, Status.MERGED, note)

        for candidate in open_candidates(merged):
            pair = {candidate.event_id, candidate.candidate_id} == {merged.pk, kept.pk}
            _close_candidate(
                candidate, user,
                DuplicateCandidate.Status.MERGED if pair else DuplicateCandidate.Status.CLOSED,
            )
        kept.refresh_from_db()
        merged.refresh_from_db()
        if sync_duplicate_flag(merged):
            merged.save(update_fields=["flags", "updated_at"])

        record(merged, Action.MERGED, actor=user,
               changes={"status": [merged_status, Status.MERGED],
                        "merged_into": [None, kept.pk]},
               note=note)
        record(kept, Action.MERGED, actor=user, changes=kept_changes,
               note=note or f"Event {merged.pk} merged in, with articles {moved}.")
    return kept
