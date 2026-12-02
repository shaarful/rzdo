"""Content management (roadmap phase 9, SRS §3.7): news with versions and archive, help centre."""
import pytest
from django.urls import reverse

from cms.models import HelpArticle, NewsArticle, NewsRevision
from cms.views import matches_page
from tests import factories as f

pytestmark = pytest.mark.django_db


def _news(**fields) -> NewsArticle:
    article = NewsArticle(**{"title": "Launch", "slug": "launch", "body": "Hello **all**.",
                             **fields})
    article.save_version()
    return article


def test_only_published_news_is_listed_and_archive_is_separate(client):
    _news(status="published")
    _news(title="Old", slug="old", status="archived")
    _news(title="Draft", slug="draft")

    listed = client.get("/api/v1/cms/news/").json()["results"]
    archived = client.get("/api/v1/cms/news/?archived=1").json()["results"]

    assert [n["slug"] for n in listed] == ["launch"]
    assert [n["slug"] for n in archived] == ["old"]
    assert client.get("/api/v1/cms/news/draft/").status_code == 404
    detail = client.get("/api/v1/cms/news/launch/").json()
    assert detail["body_html"] == "<p>Hello <strong>all</strong>.</p>"
    assert detail["published_at"] is not None


def test_markdown_is_sanitised(client):
    _news(status="published", body='<script>x()</script>[a](javascript:alert(1)) <img src=x onerror=y>')

    html = client.get("/api/v1/cms/news/launch/").json()["body_html"]

    assert "<script>" not in html and "javascript:" not in html and "onerror" not in html


def test_every_admin_save_is_a_version_that_can_be_restored(admin_client):
    article = _news(status="published")
    url = reverse("admin:cms_newsarticle_change", args=[article.pk])
    form = admin_client.get(url).context["adminform"].form
    data = {name: form[name].value() or "" for name in form.fields if name != "image"}
    data.update({"title": "Launch, updated", "pinned": "", "published_at_0": "2026-12-01",
                 "published_at_1": "10:00", "revisions-TOTAL_FORMS": "1",
                 "revisions-INITIAL_FORMS": "1", "revisions-0-id":
                     NewsRevision.objects.get().pk, "revisions-0-article": article.pk})
    response = admin_client.post(url, data)
    assert response.status_code == 302, response.context["adminform"].form.errors

    article.refresh_from_db()
    assert article.title == "Launch, updated" and article.version == 2
    first = NewsRevision.objects.get(version=1)
    admin_client.post(reverse("admin:cms_newsrevision_changelist"),
                      {"action": "restore", "_selected_action": [first.pk]})
    article.refresh_from_db()
    assert article.title == "Launch" and article.version == 3


def test_help_centre_is_seeded_and_searchable(client):
    assert HelpArticle.objects.count() >= 10

    faq = client.get("/api/v1/cms/help/?category=faq").json()
    assert all(a["category"] == "faq" for a in faq)
    search = client.get("/api/v1/cms/help/?q=CSV").json()
    assert "how-do-i-download-the-data" in [a["slug"] for a in search]
    detail = client.get("/api/v1/cms/help/how-do-i-download-the-data/").json()
    assert "<strong>Download CSV</strong>" in detail["body_html"]


def test_help_follows_the_readers_role(client, django_user_model):
    slugs = [a["slug"] for a in client.get("/api/v1/cms/help/").json()]
    assert "reviewing-events" not in slugs
    assert client.get("/api/v1/cms/help/reviewing-events/").status_code == 404

    client.force_login(f.user_with_role(django_user_model, "Moderator"))
    slugs = [a["slug"] for a in client.get("/api/v1/cms/help/").json()]
    assert "reviewing-events" in slugs and "administering-the-system" not in slugs


def test_contextual_help_for_a_page(client, django_user_model):
    client.force_login(f.user_with_role(django_user_model, "Moderator"))

    slugs = [a["slug"] for a in client.get("/api/v1/cms/help/?page=/moderation/events/5").json()]

    assert slugs == ["reviewing-events"]


@pytest.mark.parametrize("pages,path,expected", [
    (["/"], "/", True),
    (["/"], "/reports", False),
    (["/moderation"], "/moderation/events/3", True),
    (["/moderation"], "/moderationx", False),
    (["/reports/"], "/reports", True),
])
def test_matches_page(pages, path, expected):
    assert matches_page(pages, path) is expected
