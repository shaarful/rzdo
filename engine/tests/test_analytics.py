"""Public dashboard API (roadmap phase 5, FR-11 to FR-14). Approved events only."""
import csv
import io
import json
from datetime import date

import pytest

from analytics.queries import EventFilters, epi_curve
from events.models import Event
from tests import factories as f

pytestmark = pytest.mark.django_db
API = "/api/v1/analytics"


@pytest.fixture(autouse=True)
def _diseases():
    f.diseases()


def _approved(publisher="Daily News", source_type="html", **fields) -> Event:
    f.extract(f.article(publisher=publisher, source_type=source_type), {**f.ANTHRAX, **fields})
    event = Event.objects.latest("pk")
    Event.objects.filter(pk=event.pk).update(status=Event.Status.APPROVED)
    event.refresh_from_db()
    return event


def test_only_approved_events_are_public(client):
    approved = _approved()
    f.extract(f.article(), {**f.ANTHRAX, "district": "Bogura"})  # still pending

    data = client.get(f"{API}/events/").json()

    assert [e["id"] for e in data["results"]] == [approved.pk]
    assert data["results"][0]["source_name"] == "Daily News"
    assert client.get(f"{API}/events/{approved.pk}/").status_code == 200
    pending = Event.objects.filter(status="pending").get()
    assert client.get(f"{API}/events/{pending.pk}/").status_code == 404


@pytest.mark.parametrize("query,expected", [
    ("disease=Anthrax", 2),
    ("disease=rabies", 1),
    ("disease=Anthrax,Rabies", 3),
    ("country=India", 1),
    ("district=rangpur", 1),
    ("host=cattle", 1),
    ("location_type=farm", 1),
    ("source_type=rss", 1),
    ("date_from=2026-11-15", 2),
    ("date_to=2026-11-15", 1),
    ("q=Dinajpur", 1),
])
def test_filters(client, query, expected):
    _approved()
    _approved(district="Dinajpur", host="cattle", location_type="farm", event_date="2026-11-01")
    _approved(disease="rabies", country="India", district="Kolkata", source_type="rss")

    assert client.get(f"{API}/events/?{query}").json()["count"] == expected


def test_summary_counts(client):
    _approved()
    _approved(district="Dinajpur", confirmed_case_count=3, fatality_count=1)
    _approved(disease="rabies", country="India", district="Kolkata", confirmed_case_count=None)

    data = client.get(f"{API}/summary/").json()

    assert data["totals"] == {"events": 3, "confirmed": 15, "suspected": 0, "deaths": 1,
                              "countries": 2}
    assert data["by_disease"][0] == {"disease": "Anthrax", "events": 2, "confirmed": 15,
                                     "deaths": 1}
    assert {row["country"] for row in data["by_country"]} == {"Bangladesh", "India"}
    assert len(data["by_district"]) == 3


def test_epi_curve_fills_empty_weeks(client):
    _approved(event_date="2026-11-02")
    _approved(event_date="2026-11-20", district="Dinajpur")

    data = client.get(f"{API}/epicurve/?interval=week").json()

    assert data["interval"] == "week"
    assert data["periods"] == ["2026-11-02", "2026-11-09", "2026-11-16"]
    assert [p["period"] for p in data["points"]] == ["2026-11-02", "2026-11-16"]
    assert data["diseases"] == ["Anthrax"]


def test_epi_curve_by_month_with_a_date_range():
    _approved(event_date="2026-11-20")
    curve = epi_curve(EventFilters(date_from=date(2026, 9, 10), date_to=date(2026, 11, 30)),
                      "month")

    assert curve["periods"] == [date(2026, 9, 1), date(2026, 10, 1), date(2026, 11, 1)]


def test_map_has_only_events_with_coordinates(client):
    _approved()
    located = _approved(latitude=25.7, longitude=89.2, district="Kurigram")

    data = client.get(f"{API}/map/").json()

    assert [p["id"] for p in data] == [located.pk]


def test_filter_options(client):
    _approved(host="cattle")
    _approved(disease="rabies", country="India", district="Kolkata", source_type="rss")

    data = client.get(f"{API}/options/").json()

    assert data["diseases"] == ["Anthrax", "Rabies"]
    assert data["countries"] == ["Bangladesh", "India"]
    assert data["districts"] == {"Bangladesh": ["Rangpur"], "India": ["Kolkata"]}
    assert data["source_types"] == ["html", "rss"]
    assert data["first_date"] == "2026-11-20"


def test_csv_export_is_filtered_and_has_the_fr09_columns(client):
    _approved()
    _approved(disease="rabies", country="India", district="Kolkata")

    response = client.get(f"{API}/export.csv?disease=Rabies")

    assert response["Content-Type"].startswith("text/csv")
    assert "attachment" in response["Content-Disposition"]
    text = b"".join(response.streaming_content).decode("utf-8-sig")
    rows = list(csv.DictReader(io.StringIO(text)))
    assert len(rows) == 1
    assert rows[0]["disease_name"] == "Rabies"
    assert rows[0]["source_name"] == "Daily News"
    assert "corroborating_sources_count" in rows[0]


def test_json_export(client):
    _approved()

    response = client.get(f"{API}/export.json?country=Bangladesh")

    data = json.loads(response.content)
    assert data["filters"] == {"country": ["Bangladesh"]}
    assert len(data["events"]) == 1
