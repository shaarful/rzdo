"""Phase 11: styled sign-in, admin MFA, admin network restriction, partner API and RSS keys."""
import pytest
from allauth.mfa.models import Authenticator
from django.core import mail
from django.test import Client, RequestFactory
from django.urls import reverse
from django.utils import timezone

from accounts.middleware import client_ip, ip_allowed
from events.models import Event
from partners.models import PartnerAccess
from tests import factories as f

pytestmark = pytest.mark.django_db


# --- Styled allauth pages ---------------------------------------------------------------

def test_sign_in_page_uses_the_rzdo_layout(client):
    content = client.get("/accounts/login/").content.decode()

    assert "· RZDO-EWS</title>" in content
    assert 'class="card' in content
    assert 'name="login"' in content and 'name="password"' in content


# --- Network restriction ----------------------------------------------------------------

@pytest.mark.parametrize("networks,ip,allowed", [
    ([], "8.8.8.8", True),
    (["10.0.0.0/8"], "10.1.2.3", True),
    (["10.0.0.0/8", "192.168.1.0/24"], "192.168.1.9", True),
    (["10.0.0.0/8"], "8.8.8.8", False),
    (["10.0.0.0/8"], "not-an-ip", False),
])
def test_ip_allowed(settings, networks, ip, allowed):
    settings.ADMIN_ALLOWED_NETWORKS = networks
    assert ip_allowed(ip) is allowed


def test_client_ip_counts_trusted_proxies_from_the_right(settings):
    request = RequestFactory().get("/", HTTP_X_FORWARDED_FOR="6.6.6.6, 1.2.3.4, 172.18.0.1",
                                   REMOTE_ADDR="172.18.0.5")
    settings.TRUSTED_PROXY_COUNT = 0
    assert client_ip(request) == "172.18.0.5"
    settings.TRUSTED_PROXY_COUNT = 2
    assert client_ip(request) == "1.2.3.4"  # 6.6.6.6 was supplied by the visitor


def test_admin_pages_refuse_other_networks(settings, admin_client):
    settings.ADMIN_ALLOWED_NETWORKS = ["10.0.0.0/8"]

    assert admin_client.get("/admin/").status_code == 403
    assert admin_client.get("/crawl/").status_code == 403
    assert admin_client.get("/admin/", REMOTE_ADDR="10.0.0.7").status_code == 200
    assert admin_client.get("/api/v1/analytics/summary/").status_code == 200  # public API


# --- Admin two-factor sign-in -----------------------------------------------------------

def test_admin_login_goes_through_allauth_when_mfa_is_required(settings, client):
    settings.ADMIN_REQUIRE_MFA = True

    response = client.get("/admin/login/?next=/admin/sources/")

    assert response.status_code == 302
    assert response["Location"] == "/accounts/login/?next=%2Fadmin%2Fsources%2F"


def test_staff_without_an_authenticator_must_set_one_up(settings, admin_client, admin_user):
    settings.ADMIN_REQUIRE_MFA = True

    response = admin_client.get("/admin/")
    assert response.status_code == 302
    assert response["Location"].startswith(reverse("mfa_activate_totp"))

    Authenticator.objects.create(user=admin_user, type=Authenticator.Type.TOTP,
                                 data={"secret": "x"})
    assert admin_client.get("/admin/").status_code == 200


def test_mfa_is_not_required_by_default_in_development(admin_client):
    assert admin_client.get("/admin/").status_code == 200


# --- Partner API and RSS access ---------------------------------------------------------

@pytest.fixture
def approved_event():
    f.diseases()
    f.extract(f.article(), f.ANTHRAX)
    event = Event.objects.get()
    Event.objects.filter(pk=event.pk).update(status=Event.Status.APPROVED,
                                             reviewed_at=timezone.now())
    return event


def test_partner_access_flow(django_user_model, admin_client, approved_event):
    f.user_with_role(django_user_model, "Admin", "boss")
    partner_user = f.user_with_role(django_user_model, "User", "who")
    partner = Client()
    partner.force_login(partner_user)

    assert partner.get("/api/v1/partners/access/").status_code == 404
    requested = partner.put("/api/v1/partners/access/",
                            {"organisation": "WHO SEARO", "purpose": "Regional dashboards"},
                            content_type="application/json")
    assert requested.json()["status"] == "requested"
    assert "WHO SEARO" in mail.outbox[0].subject and "boss@example.org" in mail.outbox[0].to
    assert partner.post("/api/v1/partners/access/key/").status_code == 403

    access = PartnerAccess.objects.get()
    admin_client.post(reverse("admin:partners_partneraccess_changelist"),
                      {"action": "approve", "_selected_action": [access.pk]})
    assert mail.outbox[-1].to == ["who@example.org"]

    key = partner.post("/api/v1/partners/access/key/").json()["key"]
    assert key.startswith("rzdo_")
    access.refresh_from_db()
    assert access.key_hash and key not in access.key_hash  # only the hash is kept

    feed = Client().get("/api/v1/partners/events/", HTTP_AUTHORIZATION=f"Api-Key {key}")
    assert feed.status_code == 200
    assert [e["id"] for e in feed.json()["results"]] == [approved_event.pk]
    rss = Client().get(f"/api/v1/partners/events.rss?key={key}")
    assert rss.status_code == 200 and b"<rss" in rss.content
    assert b"Anthrax in Rangpur" in rss.content
    access.refresh_from_db()
    assert access.last_used_at is not None

    admin_client.post(reverse("admin:partners_partneraccess_changelist"),
                      {"action": "revoke", "_selected_action": [access.pk]})
    assert Client().get("/api/v1/partners/events/",
                        HTTP_AUTHORIZATION=f"Api-Key {key}").status_code == 401


def test_feeds_need_a_key(client):
    assert client.get("/api/v1/partners/events/").status_code == 401
    assert client.get("/api/v1/partners/events/",
                      HTTP_AUTHORIZATION="Api-Key wrong").status_code == 401
    assert client.get("/api/v1/partners/events.rss").status_code == 403


def test_updated_since_filter(django_user_model, approved_event):
    access = PartnerAccess.objects.create(
        user=f.user_with_role(django_user_model, "User", "p"), organisation="X", purpose="Y",
        status=PartnerAccess.Status.APPROVED,
    )
    key = access.new_key()
    auth = {"HTTP_AUTHORIZATION": f"Api-Key {key}"}

    assert Client().get("/api/v1/partners/events/?updated_since=2000-01-01", **auth).json()[
        "count"] == 1
    assert Client().get("/api/v1/partners/events/?updated_since=2999-01-01", **auth).json()[
        "count"] == 0
    assert Client().get("/api/v1/partners/events/?updated_since=soon", **auth).status_code == 400
