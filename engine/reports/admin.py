from django.contrib import admin, messages

from .models import DiseaseProfile, ReportSchedule, SituationReport
from .services import generate


@admin.register(DiseaseProfile)
class DiseaseProfileAdmin(admin.ModelAdmin):
    list_display = ("disease_name", "updated_at")
    search_fields = ("disease_name", "background")


@admin.register(ReportSchedule)
class ReportScheduleAdmin(admin.ModelAdmin):
    list_display = ("name", "frequency", "run_time", "is_active", "last_run_at")
    list_filter = ("frequency", "is_active")
    readonly_fields = ("last_run_at",)


@admin.register(SituationReport)
class SituationReportAdmin(admin.ModelAdmin):
    list_display = ("title", "period_start", "period_end", "status", "schedule", "created_at")
    list_filter = ("status", "schedule")
    search_fields = ("title",)
    readonly_fields = ("status", "file", "size", "error", "schedule", "requested_by",
                       "created_at", "generated_at")
    actions = ("regenerate",)

    @admin.action(description="Generate the selected reports again")
    def regenerate(self, request, queryset):
        for report in queryset:
            generate(report)
        self.message_user(request, f"{queryset.count()} reports regenerated.", messages.SUCCESS)
