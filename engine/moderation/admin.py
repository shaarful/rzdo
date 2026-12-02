"""Django admin for events, the audit trail (read-only) and duplicate suggestions.

Events are registered here rather than in the events app so that every change an
administrator makes in Django admin goes through moderation.services and is audited.
Status changes are made in the console (or the API), where the workflow rules apply.
"""
from __future__ import annotations

from django.contrib import admin, messages
from django.utils.html import format_html_join

from events.models import Event, EventSource

from . import services
from .models import AuditEntry, DuplicateCandidate


class EventSourceInline(admin.TabularInline):
    model = EventSource
    extra = 0
    can_delete = False
    fields = ("article", "is_primary", "extracted_event", "added_at")
    readonly_fields = fields

    def has_add_permission(self, request, obj=None) -> bool:
        return False


class AuditEntryInline(admin.TabularInline):
    model = AuditEntry
    extra = 0
    can_delete = False
    fields = ("created_at", "action", "actor_label", "changes", "note")
    readonly_fields = fields

    def has_add_permission(self, request, obj=None) -> bool:
        return False

    def has_change_permission(self, request, obj=None) -> bool:
        return False


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ("title", "status", "disease", "country", "district", "reference_date",
                    "flag_list", "created_at")
    list_filter = ("status", "disease", "country", "location_type")
    search_fields = ("title", "disease", "disease_as_extracted", "country", "district",
                     "village", "summary")
    date_hierarchy = "reference_date"
    inlines = (EventSourceInline, AuditEntryInline)
    readonly_fields = ("status", "title", "disease_as_extracted", "reference_date", "flags",
                       "reviewed_by", "reviewed_at", "review_note", "merged_into", "version",
                       "llm_original", "edited_fields", "created_at", "updated_at")
    fieldsets = (
        (None, {"fields": ("status", "title", "flags", "version")}),
        ("Disease", {"fields": ("disease", "disease_as_extracted", "host",
                                "affected_population_size")}),
        ("Place", {"fields": ("country", "division", "district", "village", "latitude",
                              "longitude", "location_type")}),
        ("Dates and counts", {"fields": ("event_date", "publication_date", "reference_date",
                                         "confirmed_case_count", "suspected_case_count",
                                         "fatality_count")}),
        ("Response and summary", {"fields": ("response_action", "responding_authority",
                                             "summary")}),
        ("Review", {"fields": ("reviewed_by", "reviewed_at", "review_note", "merged_into")}),
        ("Origin", {"classes": ("collapse",),
                    "fields": ("llm_original", "edited_fields", "created_at", "updated_at")}),
    )

    def has_add_permission(self, request) -> bool:
        return False  # events come from the LLM

    def has_delete_permission(self, request, obj=None) -> bool:
        return False  # their audit trail must survive; reject instead

    @admin.display(description="Flags")
    def flag_list(self, obj: Event) -> str:
        labels = dict(Event.Flag.choices)
        return ", ".join(labels.get(flag, flag) for flag in obj.flags) or "—"

    def save_model(self, request, obj, form, change):
        values = {
            name: form.cleaned_data[name]
            for name in form.changed_data
            if name in Event.EDITABLE_FIELDS
        }
        if not values:
            return
        try:
            services.edit(obj.pk, request.user, values, version=None,
                          note="Edited in Django admin.")
        except services.ModerationError as exc:
            self.message_user(request, str(exc), messages.ERROR)

    def save_formset(self, request, form, formset, change):
        pass  # both inlines are read-only


@admin.register(AuditEntry)
class AuditEntryAdmin(admin.ModelAdmin):
    list_display = ("created_at", "event", "action", "actor_label", "note")
    list_filter = ("action",)
    search_fields = ("actor_label", "note", "event__title")
    date_hierarchy = "created_at"
    readonly_fields = ("event", "actor", "actor_label", "action", "changes", "note", "created_at")

    def has_add_permission(self, request) -> bool:
        return False

    def has_change_permission(self, request, obj=None) -> bool:
        return False

    def has_delete_permission(self, request, obj=None) -> bool:
        return False


@admin.register(DuplicateCandidate)
class DuplicateCandidateAdmin(admin.ModelAdmin):
    list_display = ("event", "candidate", "score", "reason_list", "status", "created_at")
    list_filter = ("status",)
    readonly_fields = ("event", "candidate", "score", "reasons", "status", "decided_by",
                       "decided_at", "created_at")

    def has_add_permission(self, request) -> bool:
        return False

    def has_change_permission(self, request, obj=None) -> bool:
        return False

    @admin.display(description="Why")
    def reason_list(self, obj: DuplicateCandidate) -> str:
        return format_html_join(", ", "{}", ((reason,) for reason in obj.reasons))
