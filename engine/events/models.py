"""Disease events: what moderators review and what the dashboard, alerts and reports read.

Each Event starts as a copy of one event the LLM extracted (llm.ExtractedEvent). The LLM's
rows are replaced whenever an article is extracted again, so moderators work on this copy
instead, and their edits survive re-extraction. Only approved events reach the public.

Locations are plain place names and latitude/longitude until roadmap phase 10 (GeoDjango).
"""
from __future__ import annotations

from django.conf import settings
from django.db import models

from llm.models import ExtractedEvent
from raw_content.models import RawArticle


class Event(models.Model):
    """One disease occurrence: a disease, in a place, around a date (FR-09, FR-16)."""

    class Status(models.TextChoices):
        PENDING = "pending", "Pending review"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        ESCALATED = "escalated", "Escalated"
        MERGED = "merged", "Merged into another event"
        WITHDRAWN = "withdrawn", "Withdrawn (no longer in the article)"

    class Flag(models.TextChoices):
        POSSIBLE_DUPLICATE = "possible_duplicate", "Possible duplicate"
        UNKNOWN_DISEASE = "unknown_disease", "Disease not in the disease list"
        NO_LOCATION = "no_location", "No location below country level"
        NO_DATE = "no_date", "No date"
        LARGE_NUMBERS = "large_numbers", "Large case or death counts"
        SOURCE_UPDATED = "source_updated", "Article extracted again after review"
        SNIPPET_ONLY = "snippet_only", "Only the EIOS snippet was available"

    LocationType = ExtractedEvent.LocationType

    # The fields a moderator can edit, in the order the review screen shows them.
    EDITABLE_FIELDS = (
        "disease", "host", "affected_population_size",
        "country", "division", "district", "village", "latitude", "longitude", "location_type",
        "event_date", "publication_date",
        "confirmed_case_count", "suspected_case_count", "fatality_count",
        "response_action", "responding_authority", "summary",
    )

    status = models.CharField(
        max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True,
    )

    # --- Disease ---
    disease = models.CharField(
        max_length=255, blank=True, db_index=True,
        help_text="Canonical name from the disease keyword list; empty when the extracted "
                  "name matched none (flagged unknown_disease).",
    )
    disease_as_extracted = models.CharField(max_length=255, blank=True)
    host = models.CharField(max_length=255, blank=True, db_index=True)
    affected_population_size = models.PositiveBigIntegerField(null=True, blank=True)

    # --- Place (a PostGIS point replaces latitude/longitude in roadmap phase 10) ---
    country = models.CharField(max_length=255, blank=True, db_index=True)
    division = models.CharField(max_length=255, blank=True)
    district = models.CharField(max_length=255, blank=True, db_index=True)
    village = models.CharField(max_length=255, blank=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    location_type = models.CharField(max_length=20, choices=LocationType.choices, blank=True)

    # --- Dates ---
    event_date = models.DateField(null=True, blank=True)
    publication_date = models.DateField(null=True, blank=True)
    reference_date = models.DateField(
        null=True, blank=True, db_index=True,
        help_text="The event date, else the publication date. Used by the epi curve, the "
                  "filters and duplicate detection.",
    )

    # --- Counts ---
    confirmed_case_count = models.PositiveBigIntegerField(null=True, blank=True)
    suspected_case_count = models.PositiveBigIntegerField(null=True, blank=True)
    fatality_count = models.PositiveBigIntegerField(null=True, blank=True)

    # --- Response ---
    response_action = models.TextField(blank=True)
    responding_authority = models.CharField(max_length=255, blank=True)

    # --- Text ---
    title = models.CharField(max_length=512, blank=True)
    summary = models.TextField(blank=True, help_text="About 100 words, in English (FR-10).")

    # --- Moderation ---
    flags = models.JSONField(default=list, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="reviewed_events",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_note = models.TextField(blank=True)
    merged_into = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.PROTECT, related_name="merged_events",
    )
    version = models.PositiveIntegerField(
        default=1, help_text="Raised on every change, so two moderators cannot overwrite "
                             "each other's work.",
    )

    # --- Origin ---
    llm_original = models.JSONField(
        default=dict, blank=True, help_text="The FR-09 record as the LLM extracted it.",
    )
    edited_fields = models.JSONField(default=list, blank=True)

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "reference_date"]),
            models.Index(fields=["status", "disease", "country"]),
        ]

    def __str__(self) -> str:
        return self.title or f"Event {self.pk}"

    def save(self, *args, **kwargs):
        self.reference_date = self.event_date or self.publication_date
        update_fields = kwargs.get("update_fields")
        if update_fields is not None and (
            "event_date" in update_fields or "publication_date" in update_fields
        ):
            kwargs["update_fields"] = {*update_fields, "reference_date"}
        super().save(*args, **kwargs)

    @property
    def place(self) -> str:
        """The most precise place name, with the country."""
        local = self.village or self.district or self.division
        if local and self.country:
            return f"{local}, {self.country}"
        return local or self.country

    def make_title(self) -> str:
        disease = (self.disease or self.disease_as_extracted or "Unknown disease").capitalize()
        title = f"{disease} in {self.place or 'an unknown place'}"
        if self.reference_date:
            title += f", {self.reference_date:%d %b %Y}"
        return title[:512]

    @property
    def is_touched(self) -> bool:
        """True once a moderator has edited or decided on this event."""
        return self.status != self.Status.PENDING or bool(self.edited_fields) or (
            self.reviewed_at is not None
        )

    def primary_source(self) -> EventSource | None:
        sources = list(self.sources.all())
        for source in sources:
            if source.is_primary:
                return source
        return sources[0] if sources else None

    @property
    def corroborating_sources_count(self) -> int:
        """Distinct publishers reporting this event, minus the first (FR-09)."""
        names = {
            (s.article.source_name or s.article.source.name).strip().lower()
            for s in self.sources.all()
        }
        return max(0, len(names) - 1)

    def record(self) -> dict:
        """The FR-09 record of this event as it stands now (moderator edits included)."""
        primary = self.primary_source()
        article = primary.article if primary else None
        extraction = getattr(article, "extraction", None) if article else None
        return {
            "disease_name": self.disease or self.disease_as_extracted or None,
            "host": self.host or None,
            "affected_population_size": self.affected_population_size,
            "country": self.country or None,
            "division": self.division or None,
            "district": self.district or None,
            "village": self.village or None,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "location_type": self.location_type or None,
            "event_date": self.event_date.isoformat() if self.event_date else None,
            "publication_date": (
                self.publication_date.isoformat() if self.publication_date else None
            ),
            "confirmed_case_count": self.confirmed_case_count,
            "suspected_case_count": self.suspected_case_count,
            "fatality_count": self.fatality_count,
            "source_url": (article.final_url or article.url) if article else None,
            "source_name": (article.source_name or None) if article else None,
            "source_type": (article.source_type or None) if article else None,
            "source_language": (article.language or None) if article else None,
            "reporter_author": (
                (article.author or (extraction.reporter_author if extraction else "")) or None
            ) if article else None,
            "author_affiliation": (
                (extraction.author_affiliation or None) if extraction else None
            ),
            "corroborating_sources_count": self.corroborating_sources_count,
            "response_action": self.response_action or None,
            "responding_authority": self.responding_authority or None,
        }


class EventSource(models.Model):
    """An article reporting an event. Merging duplicates gives one event several sources."""

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="sources")
    article = models.ForeignKey(
        RawArticle, on_delete=models.PROTECT, related_name="event_sources",
    )
    extracted_event = models.ForeignKey(
        ExtractedEvent, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="event_sources",
        help_text="The LLM row this event was made from; emptied when the article is "
                  "extracted again and that row is replaced.",
    )
    is_primary = models.BooleanField(default=True)
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-is_primary", "added_at"]
        indexes = [models.Index(fields=["article", "event"])]

    def __str__(self) -> str:
        return f"{self.event_id} ← article {self.article_id}"
