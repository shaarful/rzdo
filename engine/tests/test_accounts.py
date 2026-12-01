"""User management (SRS v1.13 FR-01, FR-02): roles, sign-up and the /api/v1/me/ endpoint."""
from __future__ import annotations

import pytest
from django.contrib.auth.models import Group
from django.core import mail
from rest_framework.test import APIRequestFactory

from accounts.permissions import IsModerator, IsSystemAdmin
from accounts.roles import ADMIN, MODERATOR, USER, has_role, role_of

ME_URL = "/api/v1/me/"


@pytest.fixture
def make_user(django_user_model):
    def make(username: str, *groups: str, **extra):
        user = django_user_model.objects.create_user(
            username, email=f"{username}@example.org", password="Secret-pw-123", **extra
        )
        for name in groups:
            user.groups.add(Group.objects.get(name=name))
        return user

    return make


@pytest.mark.django_db
def test_the_three_role_groups_exist():
    assert set(Group.objects.values_list("name", flat=True)) >= {ADMIN, MODERATOR, USER}


@pytest.mark.django_db
def test_role_is_the_highest_group(make_user):
    assert role_of(make_user("plain")) == USER
    assert role_of(make_user("mod", USER, MODERATOR)) == MODERATOR
    assert role_of(make_user("adm", MODERATOR, ADMIN)) == ADMIN
    assert role_of(make_user("root", is_superuser=True)) == ADMIN


@pytest.mark.django_db
def test_higher_roles_include_lower_ones(make_user):
    admin = make_user("adm", ADMIN)
    moderator = make_user("mod", MODERATOR)

    assert has_role(admin, MODERATOR)
    assert has_role(moderator, MODERATOR)
    assert not has_role(moderator, ADMIN)


@pytest.mark.django_db
def test_me_for_a_visitor_says_not_signed_in(client):
    response = client.get(ME_URL)

    assert response.status_code == 200
    assert response.json() == {"authenticated": False, "email": None, "name": None, "role": None}


@pytest.mark.django_db
def test_me_for_a_moderator(client, make_user):
    client.force_login(make_user("mod", MODERATOR))

    data = client.get(ME_URL).json()

    assert data == {
        "authenticated": True,
        "email": "mod@example.org",
        "name": "mod",
        "role": MODERATOR,
    }


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("groups", "moderator_ok", "admin_ok"),
    [((USER,), False, False), ((MODERATOR,), True, False), ((ADMIN,), True, True)],
)
def test_role_permissions(make_user, groups, moderator_ok, admin_ok):
    request = APIRequestFactory().get("/")
    request.user = make_user("someone", *groups)

    assert IsModerator().has_permission(request, None) is moderator_ok
    assert IsSystemAdmin().has_permission(request, None) is admin_ok


@pytest.mark.django_db
def test_sign_up_sends_a_verification_email_and_gives_the_user_role(client, django_user_model):
    response = client.post(
        "/accounts/signup/",
        {
            "email": "new@example.org",
            "password1": "Long-enough-pw-42",
            "password2": "Long-enough-pw-42",
        },
    )

    assert response.status_code == 302
    user = django_user_model.objects.get(email="new@example.org")
    assert role_of(user) == USER
    assert list(user.groups.values_list("name", flat=True)) == [USER]
    assert len(mail.outbox) == 1
    assert "new@example.org" in mail.outbox[0].to


def test_sign_in_page_asks_for_email(client):
    content = client.get("/accounts/login/").content.decode()

    assert 'name="login"' in content
    assert 'type="email"' in content


# --- FR-02: outside their role, users get HTTP 403 ---------------------------------------

SOURCES_URL = "/api/v1/sources/"
ROLE_PAGES = ("/crawl/", "/crawl/status.json", "/llm/summary.json")


@pytest.mark.django_db
@pytest.mark.parametrize("groups", [(USER,), (MODERATOR,)])
def test_sources_api_refuses_users_and_moderators(client, make_user, groups):
    client.force_login(make_user("someone", *groups))

    assert client.get(SOURCES_URL).status_code == 403
    response = client.post(SOURCES_URL, {"name": "X", "url": "https://example.org/x"})
    assert response.status_code == 403


@pytest.mark.django_db
def test_sources_api_refuses_visitors_with_403(client):
    assert client.get(SOURCES_URL).status_code == 403


@pytest.mark.django_db
def test_sources_api_is_open_to_admins(client, make_user):
    client.force_login(make_user("adm", ADMIN))

    assert client.get(SOURCES_URL).status_code == 200


@pytest.mark.django_db
@pytest.mark.parametrize("groups", [(USER,), (MODERATOR,)])
@pytest.mark.parametrize("url", ROLE_PAGES)
def test_crawl_and_llm_pages_refuse_other_roles_with_403(client, make_user, groups, url):
    client.force_login(make_user("someone", *groups))

    assert client.get(url).status_code == 403


@pytest.mark.django_db
@pytest.mark.parametrize("url", ROLE_PAGES)
def test_crawl_and_llm_pages_send_visitors_to_sign_in(client, url):
    response = client.get(url)

    assert response.status_code == 302
    assert response["Location"].startswith("/admin/login/")


@pytest.mark.django_db
@pytest.mark.parametrize("url", ROLE_PAGES)
def test_crawl_and_llm_pages_open_for_admin_group_members(client, make_user, url):
    client.force_login(make_user("adm", ADMIN))

    assert client.get(url).status_code == 200


@pytest.mark.django_db
def test_staff_flag_alone_is_not_the_admin_role(client, make_user):
    client.force_login(make_user("clerk", is_staff=True))

    assert client.get("/crawl/").status_code == 403
    assert client.get(ME_URL).json()["role"] == USER


@pytest.mark.django_db
def test_a_disabled_admin_is_refused(client, make_user):
    user = make_user("adm", ADMIN)
    client.force_login(user)
    user.is_active = False
    user.save()

    # Django signs inactive users out, so the page asks them to sign in.
    assert client.get("/crawl/").status_code == 302
    assert not user.has_perm("sources.delete_source")


# --- The Admin group, Django staff and Django permissions --------------------------------

@pytest.mark.django_db
def test_joining_and_leaving_the_admin_group_sets_staff(make_user):
    user = make_user("someone", USER)
    admin_group = Group.objects.get(name=ADMIN)

    user.groups.add(admin_group)
    user.refresh_from_db()
    assert user.is_staff

    user.groups.remove(admin_group)
    user.refresh_from_db()
    assert not user.is_staff


@pytest.mark.django_db
def test_adding_users_from_the_group_side_sets_staff(make_user):
    user = make_user("someone")
    admin_group = Group.objects.get(name=ADMIN)

    admin_group.user_set.add(user)
    user.refresh_from_db()
    assert user.is_staff

    admin_group.user_set.clear()
    user.refresh_from_db()
    assert not user.is_staff


@pytest.mark.django_db
def test_clearing_groups_takes_staff_away_but_not_from_superusers(make_user, django_user_model):
    user = make_user("someone", ADMIN)
    root = django_user_model.objects.create_superuser("root", password="x")
    root.groups.add(Group.objects.get(name=ADMIN))

    user.groups.clear()
    root.groups.clear()

    user.refresh_from_db()
    root.refresh_from_db()
    assert not user.is_staff
    assert root.is_staff


@pytest.mark.django_db
def test_other_groups_leave_staff_alone(make_user):
    clerk = make_user("clerk", is_staff=True)

    clerk.groups.add(Group.objects.get(name=MODERATOR))
    clerk.groups.remove(Group.objects.get(name=MODERATOR))

    clerk.refresh_from_db()
    assert clerk.is_staff


@pytest.mark.django_db
def test_an_admin_cannot_be_unticked_from_staff(make_user):
    user = make_user("adm", ADMIN)

    user.is_staff = False
    user.save()

    user.refresh_from_db()
    assert user.is_staff


@pytest.mark.django_db
def test_admin_group_members_hold_every_permission(make_user):
    admin = make_user("adm", ADMIN)
    moderator = make_user("mod", MODERATOR)

    assert admin.has_perm("sources.delete_source")
    assert admin.has_module_perms("auth")
    assert not moderator.has_perm("sources.delete_source")
    assert not moderator.has_module_perms("auth")


@pytest.mark.django_db
def test_admin_group_members_can_use_django_admin(client, make_user):
    client.force_login(make_user("adm", ADMIN))

    assert client.get("/admin/").status_code == 200
    assert client.get("/admin/auth/user/").status_code == 200
