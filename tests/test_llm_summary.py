"""The LLM totals shown on the crawl dashboard."""
from __future__ import annotations

from datetime import timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from llm.models import ArticleExtraction, ExtractedEvent
from raw_content.models import RawArticle
from sources.models import Source

Status = ArticleExtraction.Status
Published = RawArticle.ProcessingStatus.PUBLISHED


def _article(processing_status=Published):
    source, _ = Source.objects.get_or_create(
        name="Test", url="https://example.com/", content_type=Source.ContentType.HTML,
    )
    n = RawArticle.objects.count()
    return RawArticle.objects.create(
        source=source, url=f"https://example.com/{n}", http_status=200,
        fetched_at=timezone.now(), body="Text", url_fingerprint=str(n), content_hash=str(n),
        is_keyword_matched=True, processing_status=processing_status,
    )


def _extraction(status=Status.COMPLETED, is_disease_event=None, events=0):
    extraction = ArticleExtraction.objects.create(
        article=_article(), status=status, is_disease_event=is_disease_event, input_hash="h",
    )
    ExtractedEvent.objects.bulk_create(
        ExtractedEvent(extraction=extraction, disease="anthrax") for _ in range(events)
    )
    return extraction


def _summary(client):
    return client.get(reverse("llm:summary")).json()


@pytest.mark.django_db
def test_counts_what_the_llm_has_done(admin_client):
    _extraction(is_disease_event=True, events=2)
    _extraction(is_disease_event=True, events=1)
    _extraction(is_disease_event=False)
    old = _extraction(is_disease_event=False)
    ArticleExtraction.objects.filter(pk=old.pk).update(
        updated_at=timezone.now() - timedelta(days=2),
    )
    _extraction(Status.RETRYING)
    _extraction(Status.FAILED)
    _extraction(Status.FAILED)
    _article()                                    # sent, not tried yet
    _article()
    _article(RawArticle.ProcessingStatus.MATCHED)  # matched, never sent

    data = _summary(admin_client)

    assert {key: value for key, value in data.items() if key != "links"} == {
        "processed": 4, "disease_events": 2, "not_disease_events": 2, "recent": 3,
        "events": 3, "retrying": 1, "failed": 2, "waiting": 2,
    }


@pytest.mark.django_db
def test_events_of_an_unfinished_extraction_are_not_counted(admin_client):
    _extraction(Status.RETRYING, events=2)

    assert _summary(admin_client)["events"] == 0


@pytest.mark.django_db
def test_each_number_links_to_its_list_in_the_admin(admin_client):
    links = _summary(admin_client)["links"]

    assert links["disease_events"] == (
        "/admin/llm/articleextraction/?status__exact=completed&is_disease_event__exact=1"
    )
    assert links["events"] == "/admin/llm/extractedevent/"
    # The admin redirects a filter it does not accept to ?e=1 instead.
    for url in links.values():
        assert admin_client.get(url).status_code == 200, url


@pytest.mark.django_db
def test_summary_is_staff_only(client):
    assert client.get(reverse("llm:summary")).status_code == 302


@pytest.mark.django_db
def test_dashboard_shows_the_llm_panel(admin_client):
    page = admin_client.get(reverse("crawler:dashboard")).content.decode()

    assert 'id="llm-totals"' in page
    assert f'data-url="{reverse("llm:summary")}"' in page
