"""Everyone who signs up gets the User role. Admins promote moderators in Django admin."""
from allauth.account.signals import user_signed_up
from django.contrib.auth.models import Group
from django.dispatch import receiver

from .roles import USER


@receiver(user_signed_up)
def give_new_users_the_user_role(request, user, **kwargs) -> None:
    group, _ = Group.objects.get_or_create(name=USER)
    user.groups.add(group)
