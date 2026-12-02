"""Daily Digest (phase 6, FR-20), situation reports (phase 7, FR-15), newsletter (phase 8, FR-21)."""
from datetime import UTC, date, datetime, time, timedelta

import pytest
from django.core import mail
from django.test import Client
from django.utils import timezone

from alerts import digest, newsletter
from alerts.models import DigestSchedule, Dispatch, Newsletter, NewsletterSettings, Subscription
from alerts.tasks import tick as alerts_tick
from events.models import Event
from reports.models import DiseaseProfile, ReportSchedule, SituationReport
from reports.services import run_due_schedules
from tests import factories as f

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _setup(settings, tmp_path):
    f.diseases()
    settings.MEDIA_ROOT = tmp_path
    settings.PUBLIC_BASE_URL = "https://rzdo.example"


def _approved(reviewed_at=None, **fields) -> Event:
    f.extract(f.article(), {**f.ANTHRAX, **fields}, summary="Word " * 150)
    event = Event.objects.latest("pk")
    Event.objects.filter(pk=event.pk).update(
        status=Event.Status.APPROVED, reviewed_at=reviewed_at or timezone.now(),
    )
    event.refresh_from_db()
    return event


def _subscriber(django_user_model, name="reader", **prefs) -> Subscription:
    user = f.user_with_role(django_user_model, "User", name)
    return Subscription.objects.create(user=user, **prefs)


# --- Daily Digest (FR-20) ---------------------------------------------------------------

def test_digest_sends_new_events_matching_each_subscriber(django_user_model):
    everything = _subscriber(django_user_model, "all", digest_enabled=True)
    rabies_only = _subscriber(django_user_model, "rabies", digest_enabled=True,
                              diseases=["Rabies"])
    _subscriber(django_user_model, "off", digest_enabled=False)
    _approved()
    f.extract(f.article(), {**f.ANTHRAX, "district": "Bogura"})  # pending: never sent

    dispatch = digest.send_daily_digest()

    assert dispatch.recipients == 1 and dispatch.events == 1
    assert len(mail.outbox) == 1
    message = mail.outbox[0]
    assert message.to == [everything.user.email]
    assert "1 new event" in message.subject
    assert "Anthrax in Rangpur" in message.body
    html = message.alternatives[0].content
    assert "https://example.com/news/" in html  # the source link
    assert f"token={everything.unsubscribe_token}" in html
    assert rabies_only.user.email not in [m.to[0] for m in mail.outbox]


def test_digest_summary_is_at_most_100_words(django_user_model):
    _subscriber(django_user_model, digest_enabled=True)
    _approved()

    digest.send_daily_digest()

    words = mail.outbox[0].body.split("Word")
    assert len(words) - 1 == 100


def test_digest_only_includes_events_approved_since_the_last_one(django_user_model):
    _subscriber(django_user_model, digest_enabled=True)
    schedule = DigestSchedule.load()
    schedule.last_sent_at = timezone.now() - timedelta(hours=1)
    schedule.save()
    _approved(reviewed_at=timezone.now() - timedelta(hours=3))

    dispatch = digest.send_daily_digest()

    assert dispatch.events == 0 and mail.outbox == []


def test_digest_schedule_due_time():
    schedule = DigestSchedule.load()
    schedule.send_time = time(6, 0)
    schedule.weekdays = [0]  # Mondays
    monday = datetime(2026, 11, 30, 6, 5, tzinfo=UTC)

    assert schedule.due_at(monday) == datetime(2026, 11, 30, 6, 0, tzinfo=UTC)
    assert schedule.due_at(monday.replace(hour=5)) is None
    assert schedule.due_at(monday + timedelta(days=1)) is None
    schedule.last_sent_at = monday
    assert schedule.due_at(monday) is None


def test_tick_sends_the_due_digest_once(django_user_model):
    _subscriber(django_user_model, digest_enabled=True)
    _approved()
    schedule = DigestSchedule.load()
    schedule.send_time = time(0, 0)
    schedule.save()

    assert "digest" in alerts_tick()
    assert alerts_tick() == {}
    assert Dispatch.objects.count() == 1


def test_subscription_api(client, django_user_model):
    client.force_login(f.user_with_role(django_user_model, "User"))

    assert client.get("/api/v1/alerts/subscription/").json()["digest_enabled"] is False
    response = client.patch("/api/v1/alerts/subscription/",
                            {"digest_enabled": True, "diseases": ["Anthrax"]},
                            content_type="application/json")

    assert response.status_code == 200
    subscription = Subscription.objects.get()
    assert subscription.digest_enabled and subscription.diseases == ["Anthrax"]


def test_subscription_needs_sign_in(client):
    assert client.get("/api/v1/alerts/subscription/").status_code == 403


def test_unsubscribe_link(client, django_user_model):
    subscription = _subscriber(django_user_model, digest_enabled=True, newsletter_enabled=True)

    response = client.post("/api/v1/alerts/unsubscribe/",
                           {"token": subscription.unsubscribe_token, "list": "digest"},
                           content_type="application/json")

    assert response.status_code == 200
    subscription.refresh_from_db()
    assert not subscription.digest_enabled and subscription.newsletter_enabled
    assert client.post("/api/v1/alerts/unsubscribe/", {"token": "nope"},
                       content_type="application/json").status_code == 404


# --- Situation reports (FR-15) ----------------------------------------------------------

@pytest.fixture
def moderator(django_user_model):
    client = Client()
    client.force_login(f.user_with_role(django_user_model, "Moderator", "mod"))
    return client


def test_moderator_generates_a_pdf_everyone_can_download(moderator, client):
    _approved()
    _approved(disease="rabies", district="Kolkata", country="India", event_date="2026-11-10")
    DiseaseProfile.objects.create(disease_name="Anthrax", background="Spore-forming bacterium.")

    response = moderator.post("/api/v1/reports/", {
        "period_start": "2026-11-01", "period_end": "2026-11-30",
    }, content_type="application/json")

    assert response.status_code == 201, response.json()
    data = response.json()
    assert data["status"] == "ready", data["error"]
    assert data["title"] == "Zoonotic diseases in South Asia, 01 Nov to 30 Nov 2026"
    download = client.get(data["download_url"])
    assert download["Content-Type"] == "application/pdf"
    assert b"".join(download.streaming_content).startswith(b"%PDF")
    assert [r["id"] for r in client.get("/api/v1/reports/").json()["results"]] == [data["id"]]


def test_only_moderators_generate_reports(client, django_user_model):
    client.force_login(f.user_with_role(django_user_model, "User"))

    response = client.post("/api/v1/reports/", {"period_start": "2026-11-01",
                                                 "period_end": "2026-11-30"},
                           content_type="application/json")

    assert response.status_code == 403


def test_a_report_with_no_events_still_builds(moderator):
    response = moderator.post("/api/v1/reports/", {
        "period_start": "2020-01-01", "period_end": "2020-01-31", "diseases": ["Rabies"],
    }, content_type="application/json")

    assert response.json()["status"] == "ready"


def test_scheduled_reports_run_once_per_slot():
    ReportSchedule.objects.create(name="Weekly anthrax", diseases=["Anthrax"],
                                  frequency="daily", run_time=time(0, 0))

    made = run_due_schedules()
    again = run_due_schedules()

    assert len(made) == 1 and again == []
    report = SituationReport.objects.get()
    assert report.status == SituationReport.Status.READY
    assert report.period_end == timezone.now().date() - timedelta(days=1)
    assert report.title.startswith("Weekly anthrax")


# --- Newsletter (FR-21) -----------------------------------------------------------------

def test_moderator_writes_previews_and_sends_a_newsletter(moderator, client, django_user_model):
    reader = _subscriber(django_user_model, newsletter_enabled=True)
    _approved()
    DiseaseProfile.objects.create(disease_name="Anthrax", background="Spore-forming bacterium.")

    created = moderator.post("/api/v1/alerts/newsletters/manage/", {
        "period_start": "2026-11-01", "period_end": "2026-11-30",
        "introduction": "Cases **rose** in Rangpur. <script>alert(1)</script>",
    }, content_type="application/json").json()
    preview = moderator.get(f"/api/v1/alerts/newsletters/manage/{created['id']}/preview/").json()

    assert "<strong>rose</strong>" in preview["html"]
    assert "<script>" not in preview["html"]
    assert "Spore-forming" in preview["html"]
    chart = f"/api/v1/alerts/newsletters/{created['id']}/charts/epicurve.png"
    assert client.get(chart).status_code == 404  # drafts are not public
    assert moderator.get(chart)["Content-Type"] == "image/png"

    sent = moderator.post(f"/api/v1/alerts/newsletters/manage/{created['id']}/send/")

    assert sent.json()["status"] == "sent" and sent.json()["recipients"] == 1
    assert mail.outbox[0].to == [reader.user.email]
    assert "https://rzdo.example/api/v1/alerts/newsletters/" in mail.outbox[0].alternatives[0].content
    assert client.get(chart).status_code == 200
    archive = client.get("/api/v1/alerts/newsletters/").json()
    assert [n["id"] for n in archive["results"]] == [created["id"]]
    again = moderator.post(f"/api/v1/alerts/newsletters/manage/{created['id']}/send/")
    assert again.status_code == 400


def test_scheduled_newsletter_waits_as_a_draft_unless_auto_send(django_user_model):
    _subscriber(django_user_model, newsletter_enabled=True)
    config = NewsletterSettings.load()
    config.is_active = True
    config.frequency = "weekly"
    config.diseases = ["Anthrax"]
    config.save()

    draft = newsletter.run_scheduled_newsletter()
    assert draft.status == Newsletter.Status.DRAFT and mail.outbox == []
    assert (draft.period_end - draft.period_start).days == 6

    config.auto_send = True
    config.save()
    sent = newsletter.run_scheduled_newsletter()
    assert sent.status == Newsletter.Status.SENT and len(mail.outbox) == 1


def test_newsletter_due_dates():
    config = NewsletterSettings.load()
    config.is_active = True
    config.frequency = "monthly"
    config.day_of_month = 1
    config.send_time = time(7, 0)

    assert config.due_at(datetime(2026, 12, 1, 8, 0, tzinfo=UTC)) is not None
    assert config.due_at(datetime(2026, 12, 2, 8, 0, tzinfo=UTC)) is None


def test_report_period_helper():
    schedule = ReportSchedule(name="x", frequency="monthly")
    start, end = schedule.period(datetime(2026, 12, 1, 5, tzinfo=UTC))
    assert (start, end) == (date(2026, 11, 1), date(2026, 11, 30))


def test_newsletter_numbers_are_grouped_and_the_default_title_follows_the_period(moderator):
    f.extract(f.article(), {**f.ANTHRAX, "confirmed_case_count": 12345})
    Event.objects.update(status=Event.Status.APPROVED, reviewed_at=timezone.now())
    created = moderator.post("/api/v1/alerts/newsletters/manage/", {
        "period_start": "2026-11-02", "period_end": "2026-12-01",
    }, content_type="application/json").json()
    assert created["title"] == "Zoonotic disease situation, 02 Nov to 01 Dec 2026"

    updated = moderator.patch(f"/api/v1/alerts/newsletters/manage/{created['id']}/", {
        "period_start": "2026-11-01", "period_end": "2026-11-30",
    }, content_type="application/json").json()
    assert updated["title"] == "Zoonotic disease situation, 01 Nov to 30 Nov 2026"
    kept = moderator.patch(f"/api/v1/alerts/newsletters/manage/{created['id']}/", {
        "title": "November special", "period_end": "2026-11-29",
    }, content_type="application/json").json()
    assert kept["title"] == "November special"

    html = moderator.get(f"/api/v1/alerts/newsletters/manage/{created['id']}/preview/").json()["html"]
    assert "12,345" in html
