"""Create events for extractions stored before the events app existed (or that failed to sync)."""
from __future__ import annotations

from django.core.management.base import BaseCommand

from events.models import EventSource
from events.services import sync_extraction
from llm.models import ArticleExtraction


class Command(BaseCommand):
    help = "Create pending events for completed LLM extractions that have none yet."

    def add_arguments(self, parser):
        parser.add_argument(
            "--all", action="store_true",
            help="Sync every completed extraction, not only those without events.",
        )

    def handle(self, *args, **options):
        extractions = ArticleExtraction.objects.filter(
            status=ArticleExtraction.Status.COMPLETED, is_disease_event=True,
        ).select_related("article")
        if not options["all"]:
            extractions = extractions.exclude(
                article_id__in=EventSource.objects.values("article_id"),
            )
        created = articles = 0
        for extraction in extractions.iterator(chunk_size=200):
            result = sync_extraction(extraction)
            created += len(result.created)
            articles += 1
        self.stdout.write(self.style.SUCCESS(
            f"{articles} articles checked, {created} events created."
        ))
