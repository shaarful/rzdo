"""Builders for articles, extractions and events, shared by the later-stage tests."""
from __future__ import annotations

from itertools import count

from django.contrib.auth.models import Group
from django.test import TestCase
from django.utils import timezone

from disease_keywords.models import DiseaseKeyword
from llm.gemini import Event as LLMEvent
from llm.gemini import Extraction, ExtractionResult
from llm.services import save_extraction
from raw_content.models import RawArticle
from sources.models import Source

_numbers = count(1)


def diseases(*pairs: tuple[str, str]) -> None:
    """Active disease keywords, given as (disease name, keyword)."""
    for name, keyword in pairs or (("Anthrax", "anthrax"), ("Avian influenza", "bird flu"),
                                   ("Rabies", "rabies")):
        DiseaseKeyword.objects.get_or_create(
            keyword=keyword, language="", defaults={"disease_name": name},
        )


def source(name: str = "Daily News") -> Source:
    found, _ = Source.objects.get_or_create(
        name=name, defaults={"url": f"https://{name.lower().replace(' ', '')}.example/",
                             "content_type": Source.ContentType.HTML},
    )
    return found


def article(*, source_name: str = "", metadata=None, publisher: str = "Daily News",
            **fields) -> RawArticle:
    n = next(_numbers)
    defaults = dict(
        source=source(publisher),
        url=f"https://example.com/news/{n}",
        http_status=200,
        fetched_at=timezone.now(),
        title=f"Article {n}",
        body="Outbreak report.",
        language="en",
        url_fingerprint=f"fp{n}",
        content_hash=f"ch{n}",
        is_keyword_matched=True,
        processing_status=RawArticle.ProcessingStatus.PUBLISHED,
        source_name=source_name or publisher,
        source_type="html",
        metadata=metadata,
    )
    return RawArticle.objects.create(**{**defaults, **fields})


def extract(target: RawArticle, *events: dict, is_disease_event: bool = True,
            summary: str = "Summary of the article."):
    """Store an extraction for the article as the LLM worker would (signal included)."""
    result = ExtractionResult(
        extraction=Extraction(
            is_disease_event=is_disease_event,
            events=[LLMEvent(**event) for event in events],
            summary=summary,
        ),
        prompt_tokens=1, response_tokens=1, input_truncated=False, raw_response="{}",
    )
    # Tests run inside a transaction that never commits, so run the on-commit signal here.
    with TestCase.captureOnCommitCallbacks(execute=True):
        return save_extraction(
            target.pk, message_id=f"{next(_numbers)}-0", input_hash="h", model="test",
            result=result,
        )


ANTHRAX = {
    "disease": "anthrax", "country": "Bangladesh", "district": "Rangpur",
    "event_date": "2026-11-20", "confirmed_case_count": 12,
}


def user_with_role(django_user_model, role: str | None, name: str = ""):
    name = name or (role or "user").lower()
    user = django_user_model.objects.create_user(name, email=f"{name}@example.org", password="x")
    if role:
        user.groups.add(Group.objects.get(name=role))
    return user
