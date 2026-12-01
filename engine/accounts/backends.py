"""The Admin role holds every Django permission, so Django admin shows admins everything."""
from __future__ import annotations

from django.contrib.auth.backends import BaseBackend

from .roles import ADMIN, has_role


class AdminRoleBackend(BaseBackend):
    """Grants permissions only; signing in is left to the other backends."""

    def _is_admin(self, user_obj) -> bool:
        if not user_obj.is_active:
            return False
        # An admin page asks for many permissions; look the role up once per request,
        # as ModelBackend does with its own permission cache.
        if not hasattr(user_obj, "_admin_role_cache"):
            user_obj._admin_role_cache = has_role(user_obj, ADMIN)
        return user_obj._admin_role_cache

    def has_perm(self, user_obj, perm, obj=None) -> bool:
        return self._is_admin(user_obj)

    def has_module_perms(self, user_obj, app_label) -> bool:
        return self._is_admin(user_obj)
