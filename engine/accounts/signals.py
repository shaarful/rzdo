"""Keep group membership and Django's flags in step.

- Everyone who signs up gets the User role. Admins promote moderators in Django admin.
- Members of the Admin group are staff, so they can open Django admin. Leaving the Admin
  group takes that away again (superusers keep it). Staff who were never in the Admin group
  keep whatever limited Django admin access they were given; their role is still User.
"""
from allauth.account.signals import user_signed_up
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.db.models.signals import m2m_changed, pre_save
from django.dispatch import receiver

from .roles import ADMIN, USER

User = get_user_model()


@receiver(user_signed_up)
def give_new_users_the_user_role(request, user, **kwargs) -> None:
    group, _ = Group.objects.get_or_create(name=USER)
    user.groups.add(group)


@receiver(pre_save, sender=User)
def admins_are_staff(sender, instance, **kwargs) -> None:
    """A form that unticks "staff status" cannot lock an admin out of Django admin."""
    if instance.pk and instance.groups.filter(name=ADMIN).exists():
        instance.is_staff = True


@receiver(m2m_changed, sender=User.groups.through)
def staff_follows_the_admin_group(sender, instance, action, reverse, pk_set, **kwargs) -> None:
    if action not in ("post_add", "post_remove", "pre_clear"):
        return
    if reverse:
        # group.user_set.add(...) / .remove(...) / .clear()
        if instance.name != ADMIN:
            return
        if action == "pre_clear":
            users = User.objects.filter(groups=instance)
        else:
            users = User.objects.filter(pk__in=pk_set)
        joined = action == "post_add"
    else:
        # user.groups.add(...) / .remove(...) / .clear()
        if action == "pre_clear":
            if not instance.groups.filter(name=ADMIN).exists():
                return
        elif not Group.objects.filter(pk__in=pk_set, name=ADMIN).exists():
            return
        users = User.objects.filter(pk=instance.pk)
        joined = action == "post_add"
        instance.is_staff = joined or instance.is_superuser
    if joined:
        users.update(is_staff=True)
    else:
        users.filter(is_superuser=False).update(is_staff=False)
