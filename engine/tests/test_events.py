"""Events made from LLM output (roadmap phase 2): creation, disease matching, flags, re-extraction."""
from datetime import date
from unittest.mock import patch

import pytest
from django.core.management import call_command

from events.diseases import canonical_disease
from events.models import Event, EventSource
from moderation.models import AuditEntry
from tests import factories as f

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _diseases():
    f.diseases()


def test_an_extraction_creates_a_pending_event_with_its_source():
    article = f.article(published_at=None)

    f.extract(article, f.ANTHRAX)

    event = Event.objects.get()
    assert event.status == Event.Status.PENDING
    assert event.disease == "Anthrax"
    assert event.disease_as_extracted == "anthrax"
    assert event.district == "Rangpur"
    assert event.reference_date == date(2026, 11, 20)
    assert event.title == "Anthrax in Rangpur, Bangladesh, 20 Nov 2026"
    assert event.summary == "Summary of the article."
    assert event.llm_original["disease_name"] == "anthrax"
    assert event.flags == []
    source = EventSource.objects.get()
    assert source.article == article and source.is_primary
    assert source.extracted_event is not None
    assert AuditEntry.objects.get().action == AuditEntry.Action.CREATED


def test_articles_that_are_not_disease_events_create_nothing():
    f.extract(f.article(), is_disease_event=False)

    assert not Event.objects.exists()


@pytest.mark.parametrize("text,expected", [
    ("anthrax", "Anthrax"),
    ("ANTHRAX", "Anthrax"),
    ("cutaneous anthrax", "Anthrax"),
    ("bird flu", "Avian influenza"),
    ("avian influenza", "Avian influenza"),
    ("highly pathogenic bird flu H5N1", "Avian influenza"),
    ("dengue", ""),
    ("", ""),
])
def test_canonical_disease(text, expected):
    assert canonical_disease(text) == expected


@pytest.mark.parametrize("fields,flag", [
    ({"disease": "mystery fever"}, "unknown_disease"),
    ({"disease": "anthrax", "country": "Bangladesh"}, "no_location"),
    ({"disease": "anthrax", "country": "Bangladesh", "district": "Rangpur"}, "no_date"),
    ({**f.ANTHRAX, "fatality_count": 5000}, "large_numbers"),
])
def test_flags(fields, flag):
    f.extract(f.article(published_at=None), fields)

    assert flag in Event.objects.get().flags


def test_coordinates_count_as_a_location():
    f.extract(f.article(), {"disease": "anthrax", "country": "India", "latitude": 22.5,
                            "longitude": 88.3, "event_date": "2026-11-01"})

    assert Event.objects.get().flags == []


def test_snippet_only_eios_articles_are_flagged():
    f.extract(f.article(metadata={"body_source": "eios_snippet"}), f.ANTHRAX)

    assert "snippet_only" in Event.objects.get().flags


def test_publication_date_is_used_when_the_event_date_is_missing():
    article = f.article(published_at=None)
    f.extract(article, {**f.ANTHRAX, "event_date": None})

    event = Event.objects.get()
    assert event.event_date is None
    assert "no_date" in event.flags


def test_re_extraction_refreshes_untouched_pending_events():
    article = f.article()
    f.extract(article, f.ANTHRAX)
    event = Event.objects.get()

    f.extract(article, {**f.ANTHRAX, "confirmed_case_count": 20})

    event.refresh_from_db()
    assert Event.objects.count() == 1
    assert event.confirmed_case_count == 20
    assert event.version == 2
    refreshed = AuditEntry.objects.filter(event=event, action=AuditEntry.Action.REFRESHED).get()
    assert refreshed.changes["confirmed_case_count"] == [12, 20]
    assert EventSource.objects.get().extracted_event is not None


def test_re_extraction_withdraws_events_the_article_no_longer_reports():
    article = f.article()
    f.extract(article, f.ANTHRAX, {**f.ANTHRAX, "district": "Dinajpur"})

    f.extract(article, f.ANTHRAX)

    statuses = sorted(Event.objects.values_list("status", flat=True))
    assert statuses == ["pending", "withdrawn"]


def test_re_extraction_keeps_reviewed_events_and_flags_them():
    article = f.article()
    f.extract(article, f.ANTHRAX)
    event = Event.objects.get()
    Event.objects.filter(pk=event.pk).update(status=Event.Status.APPROVED)

    f.extract(article, {**f.ANTHRAX, "confirmed_case_count": 99})

    event.refresh_from_db()
    assert event.status == Event.Status.APPROVED
    assert event.confirmed_case_count == 12
    assert "source_updated" in event.flags
    assert Event.objects.count() == 1
    assert AuditEntry.objects.filter(action=AuditEntry.Action.SOURCE_UPDATED).exists()


def test_re_extraction_adds_new_events():
    article = f.article()
    f.extract(article, f.ANTHRAX)

    f.extract(article, f.ANTHRAX, {**f.ANTHRAX, "disease": "rabies"})

    assert sorted(Event.objects.values_list("disease", flat=True)) == ["Anthrax", "Rabies"]


def test_backfill_creates_events_for_older_extractions():
    # Stored without its on-commit signal, as before the events app existed.
    with patch("llm.services.transaction.on_commit"):
        f.extract(f.article(), f.ANTHRAX)
    assert not Event.objects.exists()

    call_command("backfill_events")
    call_command("backfill_events")  # a second run finds nothing left to do

    assert Event.objects.count() == 1


def test_record_matches_the_fr09_fields():
    article = f.article(author="A. Reporter", language="bn")
    f.extract(article, f.ANTHRAX)

    record = Event.objects.get().record()

    assert len(record) == 24  # the 20 FR-09 fields, with location split into 4 parts
    assert record["source_language"] == "bn"
    assert record["reporter_author"] == "A. Reporter"
    assert record["corroborating_sources_count"] == 0
