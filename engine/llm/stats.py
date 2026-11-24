"""Totals for the LLM summary on the crawl dashboard.

The dashboard fetches these from this app, so the crawler never imports it.
"""
from __future__ import annotations

from datetime import timedelta

from django.db.models import Count, Q
from django.urls import reverse
from django.utils import timezone

from llm.models import ArticleExtraction, ExtractedEvent
from raw_content.models import RawArticle

RECENT = timedelta(hours=24)


def summary() -> dict:
    """What the LLM has done so far, counted by the database in three queries."""
    status = ArticleExtraction.Status
    completed = Q(status=status.COMPLETED)
    totals = ArticleExtraction.objects.aggregate(
        processed=Count("id", filter=completed),
        disease_events=Count("id", filter=completed & Q(is_disease_event=True)),
        not_disease_events=Count("id", filter=completed & Q(is_disease_event=False)),
        recent=Count("id", filter=completed & Q(updated_at__gte=timezone.now() - RECENT)),
        retrying=Count("id", filter=Q(status=status.RETRYING)),
        failed=Count("id", filter=Q(status=status.FAILED)),
    )
    totals["events"] = ExtractedEvent.objects.filter(extraction__status=status.COMPLETED).count()
    # Sent to the queue but never tried. An article whose extraction failed once is
    # counted under retrying instead.
    totals["waiting"] = RawArticle.objects.filter(
        processing_status=RawArticle.ProcessingStatus.PUBLISHED, extraction__isnull=True,
    ).count()

    extractions = reverse("admin:llm_articleextraction_changelist")
    completed_list = f"{extractions}?status__exact={status.COMPLETED}"
    totals["links"] = {
        "processed": completed_list,
        "disease_events": f"{completed_list}&is_disease_event__exact=1",
        "not_disease_events": f"{completed_list}&is_disease_event__exact=0",
        "events": reverse("admin:llm_extractedevent_changelist"),
        "retrying": f"{extractions}?status__exact={status.RETRYING}",
        "failed": f"{extractions}?status__exact={status.FAILED}",
    }
    return totals
