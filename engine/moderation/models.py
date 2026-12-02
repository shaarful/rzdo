"""Moderation: the audit trail (FR-19) and duplicate suggestions (FR-17).

The event and its status live in the events app; this app records what happened to it.
"""
from __future__ import annotations

from django.conf import settings
from django.db import models

from events.models import Event


class AuditEntryQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise PermissionError("Audit entries cannot be changed.")

    def delete(self):
        raise PermissionError("Audit entries cannot be deleted.")


class AuditEntry(models.Model):
    """One action on one event. Cannot be changed or deleted (FR-19).

    Enforced in Django (save, delete and bulk updates refuse) and, on PostgreSQL, by a
    trigger that rejects every UPDATE and DELETE on the table (migration 0002).
    """

    class Action(models.TextChoices):
        CREATED = "created", "Created from LLM output"
        REFRESHED = "refreshed", "Refreshed from a new extraction"
        SOURCE_UPDATED = "source_updated", "Article extracted again"
        WITHDRAWN = "withdrawn", "Withdrawn by a new extraction"
        EDITED = "edited", "Edited"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        ESCALATED = "escalated", "Escalated"
        REOPENED = "reopened", "Reopened"
        MERGED = "merged", "Merged"
        DUPLICATE_SUGGESTED = "duplicate_suggested", "Possible duplicate found"
        DUPLICATE_DISMISSED = "duplicate_dismissed", "Not a duplicate"

    event = models.ForeignKey(Event, on_delete=models.PROTECT, related_name="audit_entries")
    # PROTECT: deleting a user would rewrite their entries. Deactivate users instead.
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT,
        related_name="moderation_audit_entries",
        help_text="Empty for actions the system took.",
    )
    actor_label = models.CharField(
        max_length=255, blank=True, help_text="Who, as shown at the time (email or username).",
    )
    action = models.CharField(max_length=24, choices=Action.choices, db_index=True)
    changes = models.JSONField(
        default=dict, blank=True, help_text="Field name → [old value, new value].",
    )
    note = models.TextField(blank=True, help_text="The moderator's rationale.")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    objects = AuditEntryQuerySet.as_manager()

    class Meta:
        ordering = ["created_at", "id"]
        verbose_name_plural = "audit entries"

    def __str__(self) -> str:
        who = self.actor_label or "system"
        return f"{self.get_action_display()} by {who} on event {self.event_id}"

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise PermissionError("Audit entries cannot be changed.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise PermissionError("Audit entries cannot be deleted.")


class DuplicateCandidate(models.Model):
    """Two events that may be the same occurrence (FR-17). Merged only by a moderator."""

    class Status(models.TextChoices):
        OPEN = "open", "Waiting for a moderator"
        MERGED = "merged", "Merged"
        DISMISSED = "dismissed", "Not a duplicate"
        CLOSED = "closed", "Closed (one event was merged elsewhere)"

    # The newer event and the older one it may repeat.
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="duplicate_of_set")
    candidate = models.ForeignKey(
        Event, on_delete=models.CASCADE, related_name="duplicated_by_set",
    )
    score = models.FloatField(help_text="0–1; higher means more likely the same event.")
    reasons = models.JSONField(default=list, blank=True)
    status = models.CharField(
        max_length=10, choices=Status.choices, default=Status.OPEN, db_index=True,
    )
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="+",
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-score", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["event", "candidate"], name="unique_duplicate_pair"),
        ]

    def __str__(self) -> str:
        return f"Event {self.event_id} ≈ event {self.candidate_id} ({self.score:.2f})"

    def other(self, event: Event) -> Event:
        return self.candidate if event.pk == self.event_id else self.event
