"""Serializers for the public dashboard API."""
from __future__ import annotations

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from events.models import Event


class PublicEventSerializer(serializers.ModelSerializer):
    """An approved event as the public sees it: the moderated FR-09 record."""

    place = serializers.CharField(read_only=True)
    source_url = serializers.SerializerMethodField()
    source_name = serializers.SerializerMethodField()
    source_type = serializers.SerializerMethodField()
    source_language = serializers.SerializerMethodField()
    corroborating_sources_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Event
        fields = (
            "id", "title", "disease", "host", "affected_population_size",
            "country", "division", "district", "village", "place", "latitude", "longitude",
            "location_type", "event_date", "publication_date", "reference_date",
            "confirmed_case_count", "suspected_case_count", "fatality_count",
            "response_action", "responding_authority", "summary",
            "source_url", "source_name", "source_type", "source_language",
            "corroborating_sources_count", "updated_at",
        )
        read_only_fields = fields

    def _article(self, event: Event):
        primary = event.primary_source()
        return primary.article if primary else None

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_source_url(self, event: Event):
        article = self._article(event)
        return (article.final_url or article.url) if article else None

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_source_name(self, event: Event):
        article = self._article(event)
        return (article.source_name or article.source.name) if article else None

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_source_type(self, event: Event):
        article = self._article(event)
        return article.source_type if article else None

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_source_language(self, event: Event):
        article = self._article(event)
        return article.language if article else None


class TotalsSerializer(serializers.Serializer):
    events = serializers.IntegerField()
    confirmed = serializers.IntegerField()
    suspected = serializers.IntegerField()
    deaths = serializers.IntegerField()
    countries = serializers.IntegerField()


class GroupSerializer(serializers.Serializer):
    disease = serializers.CharField(required=False)
    country = serializers.CharField(required=False)
    district = serializers.CharField(required=False)
    host = serializers.CharField(required=False)
    events = serializers.IntegerField()
    confirmed = serializers.IntegerField()
    deaths = serializers.IntegerField()


class DashboardSummarySerializer(serializers.Serializer):
    totals = TotalsSerializer()
    by_disease = GroupSerializer(many=True)
    by_country = GroupSerializer(many=True)
    by_district = GroupSerializer(many=True)
    by_host = GroupSerializer(many=True)
    undated = serializers.IntegerField()


class EpiPointSerializer(serializers.Serializer):
    period = serializers.DateField()
    disease = serializers.CharField()
    events = serializers.IntegerField()
    confirmed = serializers.IntegerField()
    suspected = serializers.IntegerField()
    deaths = serializers.IntegerField()


class EpiCurveSerializer(serializers.Serializer):
    interval = serializers.ChoiceField(choices=["day", "week", "month"])
    periods = serializers.ListField(child=serializers.DateField())
    diseases = serializers.ListField(child=serializers.CharField())
    points = EpiPointSerializer(many=True)


class MapPointSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    title = serializers.CharField()
    disease = serializers.CharField()
    country = serializers.CharField()
    district = serializers.CharField()
    latitude = serializers.FloatField()
    longitude = serializers.FloatField()
    reference_date = serializers.DateField(allow_null=True)
    confirmed_case_count = serializers.IntegerField(allow_null=True)
    fatality_count = serializers.IntegerField(allow_null=True)


class OptionSerializer(serializers.Serializer):
    value = serializers.CharField()
    label = serializers.CharField()


class FilterOptionsSerializer(serializers.Serializer):
    diseases = serializers.ListField(child=serializers.CharField())
    hosts = serializers.ListField(child=serializers.CharField())
    countries = serializers.ListField(child=serializers.CharField())
    districts = serializers.DictField(child=serializers.ListField(child=serializers.CharField()))
    location_types = OptionSerializer(many=True)
    source_types = serializers.ListField(child=serializers.CharField())
    first_date = serializers.DateField(allow_null=True)
    last_date = serializers.DateField(allow_null=True)
