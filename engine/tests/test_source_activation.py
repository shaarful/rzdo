"""FR-04: a source is put on the schedule only after a test crawl of its current URL."""
from unittest.mock import MagicMock, patch

import pytest
from django.contrib.auth.models import Group
from django.urls import reverse
from django.utils import timezone

from crawler.fetchers.base import FetchResult
from crawler.pipeline import detected_kind, run_for_source
from sources.models import Source

LIST_URL = "admin:sources_source_changelist"


def _source(**kwargs):
    defaults = {"name": "Feed", "url": "https://example.org/feed", "content_type": "rss"}
    return Source.objects.create(**{**defaults, **kwargs})


def _edit(client, source, **overrides):
    """Post the edit form as the page presents it; an override of None leaves a field out."""
    url = reverse("admin:sources_source_change", args=[source.pk])
    form = client.get(url).context["adminform"].form
    data = {name: form[name].value() for name in form.fields}
    data = {k: "on" if v is True else ("" if v in (None, False) else v) for k, v in data.items()}
    if data.get("is_active") == "":
        del data["is_active"]
    data.update(overrides)
    return client.post(url, {k: v for k, v in data.items() if v is not None})


@pytest.mark.django_db
def test_admin_form_refuses_to_schedule_an_untested_source(admin_client):
    source = _source()

    response = _edit(admin_client, source, is_active="on")

    assert response.status_code == 200
    assert "not passed a test crawl" in str(response.context["adminform"].form.errors)
    source.refresh_from_db()
    assert source.is_active is False


@pytest.mark.django_db
def test_admin_form_schedules_a_tested_source(admin_client):
    source = _source(test_crawl_passed_at=timezone.now())

    response = _edit(admin_client, source, is_active="on")

    assert response.status_code == 302
    source.refresh_from_db()
    assert source.is_active is True


@pytest.mark.django_db
def test_changing_the_url_clears_the_test_and_needs_scheduling_off(admin_client):
    source = _source(test_crawl_passed_at=timezone.now(), is_active=True)

    refused = _edit(admin_client, source, url="https://example.org/other")
    assert refused.status_code == 200
    assert "URL or type changed" in str(refused.context["adminform"].form.errors)

    accepted = _edit(admin_client, source, url="https://example.org/other", is_active=None)
    assert accepted.status_code == 302
    source.refresh_from_db()
    assert source.url == "https://example.org/other"
    assert source.is_active is False
    assert source.test_crawl_passed_at is None


@pytest.mark.django_db
def test_an_already_scheduled_untested_source_can_still_be_edited(admin_client):
    """Sources scheduled before FR-04 was enforced are not locked out of other edits."""
    source = _source(is_active=True)

    response = _edit(admin_client, source, crawl_interval_minutes="15")

    assert response.status_code == 302
    source.refresh_from_db()
    assert source.is_active is True
    assert source.crawl_interval_seconds == 900


@pytest.mark.django_db
def test_bulk_start_skips_untested_sources(admin_client):
    tested = _source(name="Tested", url="https://a.org/feed", test_crawl_passed_at=timezone.now())
    untested = _source(name="Untested", url="https://b.org/feed")

    response = admin_client.post(
        reverse(LIST_URL),
        {"action": "start_scheduling", "_selected_action": [tested.pk, untested.pk]},
        follow=True,
    )

    tested.refresh_from_db()
    untested.refresh_from_db()
    assert tested.is_active is True
    assert untested.is_active is False
    assert "Untested" in response.content.decode()


@pytest.fixture
def api_admin(client, django_user_model):
    user = django_user_model.objects.create_user("api-admin", password="x")
    user.groups.add(Group.objects.get(name="Admin"))
    client.force_login(user)
    return client


@pytest.mark.django_db
def test_api_refuses_to_create_an_active_source(api_admin):
    response = api_admin.post(
        "/api/v1/sources/",
        {"name": "New", "url": "https://n.org/feed", "content_type": "rss", "is_active": True},
        content_type="application/json",
    )

    assert response.status_code == 400
    assert "is_active" in response.json()
    assert not Source.objects.exists()


@pytest.mark.django_db
def test_api_activates_a_tested_source_and_records_who_added_it(api_admin):
    created = api_admin.post(
        "/api/v1/sources/",
        {"name": "New", "url": "https://n.org/feed", "content_type": "rss"},
        content_type="application/json",
    )
    assert created.status_code == 201
    source = Source.objects.get()
    assert source.added_by.username == "api-admin"

    Source.objects.filter(pk=source.pk).update(test_crawl_passed_at=timezone.now())
    response = api_admin.patch(
        f"/api/v1/sources/{source.pk}/", {"is_active": True}, content_type="application/json",
    )

    assert response.status_code == 200
    source.refresh_from_db()
    assert source.is_active is True


@pytest.mark.django_db
def test_api_url_change_clears_the_test(api_admin):
    source = _source(test_crawl_passed_at=timezone.now())

    response = api_admin.patch(
        f"/api/v1/sources/{source.pk}/", {"url": "https://example.org/new"},
        content_type="application/json",
    )

    assert response.status_code == 200
    source.refresh_from_db()
    assert source.test_crawl_passed_at is None


def _result(url, body: bytes, content_type="text/html"):
    return FetchResult(
        url=url, status_code=200, body=body, headers={"content-type": content_type},
        final_url=url,
    )


@pytest.mark.parametrize("body,kind", [
    (b'<?xml version="1.0"?>\n<rss version="2.0"><channel></channel></rss>', "feed"),
    (b'<feed xmlns="http://www.w3.org/2005/Atom">', "feed"),
    (b"<!DOCTYPE html><html><body>x</body></html>", "html"),
    (b"  <html lang='en'>", "html"),
    (b"%PDF-1.7", ""),
])
def test_detected_kind(body, kind):
    assert detected_kind(_result("https://x.org", body)) == kind


@pytest.mark.django_db
def test_a_successful_crawl_stamps_the_test(settings):
    settings.LLM_QUEUE_ENABLED = False
    source = _source()
    fetcher = MagicMock()
    fetcher.fetch.return_value = _result(
        source.url, b'<?xml version="1.0"?><rss version="2.0"><channel></channel></rss>',
        content_type="application/rss+xml",
    )
    with patch("crawler.pipeline._fetcher_for", return_value=fetcher):
        run_for_source(source.pk)

    source.refresh_from_db()
    assert source.test_crawl_passed_at is not None


@pytest.mark.django_db
def test_an_rss_source_that_serves_a_web_page_fails_its_test():
    source = _source()
    fetcher = MagicMock()
    fetcher.fetch.return_value = _result(source.url, b"<!DOCTYPE html><html><body></body></html>")
    with (
        patch("crawler.pipeline._fetcher_for", return_value=fetcher),
        pytest.raises(RuntimeError, match="is a web page"),
    ):
        run_for_source(source.pk)

    source.refresh_from_db()
    assert source.test_crawl_passed_at is None
