from celery import shared_task


@shared_task(name="reports.tasks.tick")
def tick() -> list[int]:
    """Celery beat: generate the scheduled situation reports that are due."""
    from .services import run_due_schedules

    return [report.pk for report in run_due_schedules()]
