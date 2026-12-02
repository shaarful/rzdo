"""Turn each stored LLM extraction into pending events (llm never imports events)."""
from __future__ import annotations

import structlog
from django.dispatch import receiver

from llm.signals import extraction_saved

from .services import sync_extraction

log = structlog.get_logger(__name__)


@receiver(extraction_saved, dispatch_uid="events.sync_extraction")
def create_events_from_extraction(sender, extraction, **kwargs) -> None:
    try:
        sync_extraction(extraction)
    except Exception:
        # The extraction is already stored; backfill_events can make the events later.
        log.exception("events.sync_failed", extraction_id=extraction.pk)
        raise
