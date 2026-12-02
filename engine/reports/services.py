"""Generate situation reports and store the PDF (FR-15)."""
from __future__ import annotations

from datetime import date

import structlog
from django.core.files.base import ContentFile
from django.utils import timezone

from .models import ReportSchedule, SituationReport
from .pdf import build_pdf

log = structlog.get_logger(__name__)


def default_title(diseases: list[str], countries: list[str], start: date, end: date) -> str:
    what = ", ".join(diseases) if diseases else "Zoonotic diseases"
    where = ", ".join(countries) if countries else "South Asia"
    return f"{what} in {where}, {start:%d %b} to {end:%d %b %Y}"


def generate(report: SituationReport) -> SituationReport:
    """Build the PDF for a saved report; records failures on the report instead of raising."""
    try:
        pdf = build_pdf(title=report.title, start=report.period_start, end=report.period_end,
                        diseases=report.diseases, countries=report.countries)
        name = f"situation-report-{report.pk}-{report.period_end:%Y%m%d}.pdf"
        report.file.save(name, ContentFile(pdf), save=False)
        report.size = len(pdf)
        report.status = SituationReport.Status.READY
        report.error = ""
        log.info("report.generated", report_id=report.pk, bytes=len(pdf))
    except Exception as exc:
        report.status = SituationReport.Status.FAILED
        report.error = f"{type(exc).__name__}: {exc}"
        log.exception("report.failed", report_id=report.pk)
    report.generated_at = timezone.now()
    report.save()
    return report


def request_report(*, diseases, countries, start: date, end: date, title: str = "",
                   user=None, schedule: ReportSchedule | None = None) -> SituationReport:
    report = SituationReport.objects.create(
        title=title or default_title(diseases, countries, start, end),
        diseases=diseases, countries=countries, period_start=start, period_end=end,
        requested_by=user if user is not None and user.is_authenticated else None,
        schedule=schedule,
    )
    return generate(report)


def run_due_schedules(now=None) -> list[SituationReport]:
    now = now or timezone.now()
    made = []
    for schedule in ReportSchedule.objects.filter(is_active=True):
        slot = schedule.due_at(now)
        if slot is None:
            continue
        start, end = schedule.period(now)
        made.append(request_report(
            diseases=schedule.diseases, countries=schedule.countries, start=start, end=end,
            title=f"{schedule.name}, {start:%d %b} to {end:%d %b %Y}", schedule=schedule,
        ))
        schedule.last_run_at = slot
        schedule.save(update_fields=["last_run_at"])
    return made
