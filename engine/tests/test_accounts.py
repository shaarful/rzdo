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
