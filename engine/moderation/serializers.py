"""Serializers for the moderation API (moderators only)."""
from __future__ import annotations

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from events.models import Event, EventSource

from .models import AuditEntry, DuplicateCandidate


class EventListSerializer(serializers.ModelSerializer):
    place = serializers.CharField(read_only=True)
    flags = serializers.ListField(child=serializers.CharField(), read_only=True)
    source_name = serializers.SerializerMethodField()
    source_type = serializers.SerializerMethodField()
    source_count = serializers.SerializerMethodField()

    class Meta:
        model = Event
        fields = (
            "id", "title", "status", "disease", "disease_as_extracted", "host",
            "country", "division", "district", "village", "place", "reference_date",
            "confirmed_case_count", "suspected_case_count", "fatality_count",
            "flags", "source_name", "source_type", "source_count", "version",
            "created_at", "updated_at",
        )
        read_only_fields = fields

    def _primary(self, event: Event):
        primary = event.primary_source()
        return primary.article if primary else None

    def get_source_name(self, event: Event) -> str | None:
        article = self._primary(event)
        return (article.source_name or article.source.name) if article else None

    def get_source_type(self, event: Event) -> str | None:
        article = self._primary(event)
        return article.source_type if article else None

    def get_source_count(self, event: Event) -> int:
        return len(event.sources.all())


class ArticleSerializer(serializers.Serializer):
    """The article behind an event, as the review screen shows it."""

    id = serializers.IntegerField()
    title = serializers.CharField()
    url = serializers.CharField()
    source_name = serializers.CharField()
    source_type = serializers.CharField()
    language = serializers.CharField()
    published_at = serializers.DateTimeField(allow_null=True)
    body = serializers.CharField()
    translated_title = serializers.CharField()
    translated_body = serializers.CharField()
    summary = serializers.CharField()
    snippet_only = serializers.BooleanField()


class EventSourceSerializer(serializers.ModelSerializer):
    article = serializers.SerializerMethodField()

    class Meta:
        model = EventSource
        fields = ("id", "is_primary", "added_at", "article")
        read_only_fields = fields

    @extend_schema_field(ArticleSerializer)
    def get_article(self, source: EventSource) -> dict:
        article = source.article
        extraction = getattr(article, "extraction", None)
        return ArticleSerializer({
            "id": article.pk,
            "title": article.title,
            "url": article.final_url or article.url,
            "source_name": article.source_name or article.source.name,
            "source_type": article.source_type,
            "language": article.language,
            "published_at": article.published_at,
            "body": article.body,
            "translated_title": extraction.translated_title if extraction else "",
            "translated_body": extraction.translated_body if extraction else "",
            "summary": extraction.summary if extraction else "",
            "snippet_only": (article.metadata or {}).get("body_source") == "eios_snippet",
        }).data


class EventDetailFieldsSerializer(serializers.ModelSerializer):
    """Every field of an event, without its sources (used for duplicates side by side)."""

    place = serializers.CharField(read_only=True)
    flags = serializers.ListField(child=serializers.CharField(), read_only=True)

    class Meta:
        model = Event
        fields = ("id", "title", "status", "place", "reference_date", "flags", "version",
                  "disease_as_extracted", *Event.EDITABLE_FIELDS)
        read_only_fields = fields


class DuplicateSerializer(serializers.ModelSerializer):
    other = serializers.SerializerMethodField()

    class Meta:
        model = DuplicateCandidate
        fields = ("id", "score", "reasons", "status", "created_at", "other")
        read_only_fields = fields

    reasons = serializers.ListField(child=serializers.CharField(), read_only=True)

    @extend_schema_field(EventDetailFieldsSerializer)
    def get_other(self, candidate: DuplicateCandidate) -> dict:
        event = self.context["event"]
        return EventDetailFieldsSerializer(candidate.other(event)).data


class EventDetailSerializer(serializers.ModelSerializer):
    place = serializers.CharField(read_only=True)
    corroborating_sources_count = serializers.IntegerField(read_only=True)
    reviewed_by = serializers.SerializerMethodField()
    flags = serializers.ListField(child=serializers.CharField(), read_only=True)
    edited_fields = serializers.ListField(child=serializers.CharField(), read_only=True)
    llm_original = serializers.DictField(read_only=True)
    sources = EventSourceSerializer(many=True, read_only=True)
    duplicates = serializers.SerializerMethodField()
    record = serializers.SerializerMethodField()

    class Meta:
        model = Event
        fields = (
            "id", "title", "status", "place", "reference_date", "flags", "version",
            "disease_as_extracted", *Event.EDITABLE_FIELDS,
            "llm_original", "edited_fields", "record", "corroborating_sources_count",
            "reviewed_by", "reviewed_at", "review_note", "merged_into",
            "created_at", "updated_at", "sources", "duplicates",
        )
        read_only_fields = fields

    def get_reviewed_by(self, event: Event) -> str | None:
        user = event.reviewed_by
        return (user.email or user.get_username()) if user else None

    @extend_schema_field(DuplicateSerializer(many=True))
    def get_duplicates(self, event: Event) -> list[dict]:
        from django.db.models import Q

        candidates = DuplicateCandidate.objects.filter(
            Q(event=event) | Q(candidate=event),
        ).select_related("event", "candidate")
        return DuplicateSerializer(candidates, many=True, context={"event": event}).data

    @extend_schema_field(serializers.DictField())
    def get_record(self, event: Event) -> dict:
        """The FR-09 record as it stands, moderator edits included."""
        return event.record()


class EventEditSerializer(serializers.ModelSerializer):
    """PATCH body: any editable fields, plus the version the client loaded."""

    version = serializers.IntegerField()
    note = serializers.CharField(required=False, allow_blank=True, default="")

    class Meta:
        model = Event
        fields = (*Event.EDITABLE_FIELDS, "version", "note")
        extra_kwargs = {name: {"required": False} for name in Event.EDITABLE_FIELDS}


class ActionSerializer(serializers.Serializer):
    version = serializers.IntegerField()
    note = serializers.CharField(required=False, allow_blank=True, default="")


class RejectSerializer(serializers.Serializer):
    version = serializers.IntegerField()
    reason = serializers.CharField()


class MergeSerializer(serializers.Serializer):
    version = serializers.IntegerField()
    into = serializers.IntegerField(help_text="The event to keep.")
    take_fields = serializers.ListField(
        child=serializers.ChoiceField(choices=Event.EDITABLE_FIELDS), required=False, default=list,
        help_text="Fields whose value comes from this event rather than the kept one.",
    )
    note = serializers.CharField(required=False, allow_blank=True, default="")


class DismissSerializer(serializers.Serializer):
    note = serializers.CharField(required=False, allow_blank=True, default="")


class AuditEntrySerializer(serializers.ModelSerializer):
    actor = serializers.CharField(source="actor_label")
    action_label = serializers.CharField(source="get_action_display")

    class Meta:
        model = AuditEntry
        fields = ("id", "action", "action_label", "actor", "changes", "note", "created_at")
        read_only_fields = fields

    changes = serializers.DictField(read_only=True)


class ModerationSummarySerializer(serializers.Serializer):
    pending = serializers.IntegerField()
    escalated = serializers.IntegerField()
    flagged = serializers.IntegerField()
    duplicates = serializers.IntegerField()
