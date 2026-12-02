"""Situation reports (FR-15): PDFs generated on demand or on a schedule, kept for download."""
from __future__ import annotations

from datetime import UTC, datetime, time, timedelta

from django.conf import settings
from django.db import models


class DiseaseProfile(models.Model):
    """Background text for a disease, written by administrators. Used in situation reports
    and newsletters ("historical background", FR-21)."""

    disease_name = models.CharField(
        max_length=255, unique=True,
        help_text="The canonical name, exactly as in the disease keyword list.",
    )
    background = models.TextField(
        help_text="A few paragraphs: transmission, hosts, history in the region. Plain text.",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["disease_name"]

    def __str__(self) -> str:
        return self.disease_name


class ReportSchedule(models.Model):
    """A situation report generated automatically (FR-15: "on a configurable scheduled basis")."""

    class Frequency(models.TextChoices):
        DAILY = "daily", "Daily"
        WEEKLY = "weekly", "Weekly"
        MONTHLY = "monthly", "Monthly"

    name = models.CharField(max_length=255, help_text="Used as the report title.")
    diseases = models.JSONField(default=list, blank=True, help_text="Empty means all.")
    countries = models.JSONField(default=list, blank=True, help_text="Empty means all.")
    frequency = models.CharField(max_length=10, choices=Frequency.choices,
                                 default=Frequency.WEEKLY)
    weekday = models.PositiveSmallIntegerField(
        default=0, help_text="For weekly reports: 0 = Monday … 6 = Sunday.",
    )
    day_of_month = models.PositiveSmallIntegerField(default=1, help_text="For monthly (1–28).")
    run_time = models.TimeField(default=time(5, 0), help_text="In UTC.")
    period_days = models.PositiveSmallIntegerField(
        default=0, help_text="Days the report covers. 0 = 1, 7 or 30 to match the frequency.",
    )
    is_active = models.BooleanField(default=True)
    last_run_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return f"{self.name} ({self.get_frequency_display().lower()})"

    def days(self) -> int:
        if self.period_days:
            return self.period_days
        return {"daily": 1, "weekly": 7, "monthly": 30}[self.frequency]

    def due_at(self, now: datetime) -> datetime | None:
        if not self.is_active:
            return None
        if self.frequency == self.Frequency.WEEKLY and now.weekday() != self.weekday:
            return None
        if self.frequency == self.Frequency.MONTHLY and now.day != min(self.day_of_month, 28):
            return None
        slot = datetime.combine(now.date(), self.run_time, tzinfo=UTC)
        if now < slot or (self.last_run_at and self.last_run_at >= slot):
            return None
        return slot

    def period(self, now: datetime):
        end = now.date() - timedelta(days=1)
        return end - timedelta(days=self.days() - 1), end


def _report_path(report: SituationReport, filename: str) -> str:
    return f"reports/{report.created_at:%Y/%m}/{filename}"


class SituationReport(models.Model):
    class Status(models.TextChoices):
        GENERATING = "generating", "Generating"
        READY = "ready", "Ready"
        FAILED = "failed", "Failed"

    title = models.CharField(max_length=255)
    diseases = models.JSONField(default=list, blank=True, help_text="Empty means all.")
    countries = models.JSONField(default=list, blank=True, help_text="Empty means all.")
    period_start = models.DateField()
    period_end = models.DateField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.GENERATING,
                              db_index=True)
    file = models.FileField(upload_to=_report_path, blank=True)
    size = models.PositiveIntegerField(default=0)
    error = models.TextField(blank=True)
    schedule = models.ForeignKey(ReportSchedule, null=True, blank=True,
                                 on_delete=models.SET_NULL, related_name="reports")
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                                     on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    generated_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.title
