"""The three user classes of SRS v1.13 (FR-02), kept as Django groups.

A user's role is the highest group they belong to. Superusers always count as admins.
Users with no group are treated as ordinary users.
"""
from __future__ import annotations

from django.contrib.auth.models import AbstractBaseUser, AnonymousUser

ADMIN = "Admin"
MODERATOR = "Moderator"
USER = "User"

# Highest first: a user in both Admin and Moderator is an admin.
ROLES = (ADMIN, MODERATOR, USER)


def role_of(user: AbstractBaseUser | AnonymousUser) -> str | None:
    """The user's role name, or None for a visitor who is not signed in."""
    if not user.is_authenticated:
        return None
    if user.is_superuser:
        return ADMIN
    groups = set(user.groups.values_list("name", flat=True))
    for role in ROLES:
        if role in groups:
            return role
    return USER


def has_role(user: AbstractBaseUser | AnonymousUser, role: str) -> bool:
    """True when the user holds this role or a higher one."""
    current = role_of(user)
    if current is None:
        return False
    return ROLES.index(current) <= ROLES.index(role)
