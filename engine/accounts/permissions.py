"""DRF permissions for the RZDO roles. Outside their role, users get HTTP 403 (FR-02)."""
from rest_framework.permissions import BasePermission

from .roles import ADMIN, MODERATOR, has_role


class IsModerator(BasePermission):
    """Moderators and admins."""

    def has_permission(self, request, view) -> bool:
        return has_role(request.user, MODERATOR)


class IsSystemAdmin(BasePermission):
    """System administrators only."""

    def has_permission(self, request, view) -> bool:
        return has_role(request.user, ADMIN)
