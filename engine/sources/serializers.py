"""DRF serializers for the Source REST API."""
from rest_framework import serializers

from .models import Source


class SourceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Source
        fields = "__all__"
        read_only_fields = (
            "test_crawl_passed_at", "last_crawled_at", "next_crawl_at", "consecutive_failures",
            "is_temporarily_unavailable", "unavailable_until", "added_by",
        )

    def validate(self, attrs):
        """A source is scheduled only after a test crawl of its current URL (FR-04)."""
        instance = self.instance
        saved = instance is not None
        target_changed = saved and any(
            name in attrs and attrs[name] != getattr(instance, name)
            for name in ("url", "content_type")
        )
        candidate = Source(
            is_active=attrs.get("is_active", instance.is_active if saved else False),
            test_crawl_passed_at=instance.test_crawl_passed_at if saved else None,
        )
        error = candidate.activation_error(
            was_active=saved and instance.is_active, target_changed=target_changed,
        )
        if error:
            raise serializers.ValidationError({"is_active": error})
        if target_changed:
            attrs["test_crawl_passed_at"] = None
        return attrs

    def create(self, validated_data):
        request = self.context.get("request")
        if request is not None and request.user.is_authenticated:
            validated_data["added_by"] = request.user
        return super().create(validated_data)
