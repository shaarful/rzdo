"""Celery beat runs alerts.tick every few minutes; it sends whatever the schedules say is due."""
from __future__ import annotations

import structlog
from celery import shared_task
from django.utils import timezone

log = structlog.get_logger(__name__)


@shared_task(name="alerts.tasks.tick")
def tick() -> dict:
    from .digest import send_daily_digest
    from .models import DigestSchedule, NewsletterSettings
    from .newsletter import run_scheduled_newsletter

    now = timezone.now()
    done = {}
    slot = DigestSchedule.load().due_at(now)
    if slot is not None:
        done["digest"] = send_daily_digest(now, slot=slot).recipients
    slot = NewsletterSettings.load().due_at(now)
    if slot is not None:
        newsletter = run_scheduled_newsletter(now, slot=slot)
        done["newsletter"] = newsletter.pk
    return done
