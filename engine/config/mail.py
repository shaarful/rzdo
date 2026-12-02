"""Plain notification emails to people with a role."""
from __future__ import annotations

import structlog
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import EmailMessage
from django.db.models import Q

log = structlog.get_logger(__name__)


def admin_emails() -> list[str]:
    users = get_user_model().objects.filter(
        Q(groups__name="Admin") | Q(is_superuser=True), is_active=True,
    ).exclude(email="")
    return sorted(set(users.values_list("email", flat=True)))


def send(subject: str, body: str, to: list[str]) -> None:
    """Send, logging instead of failing: a notification must never break the action."""
    if not to:
        return
    try:
        EmailMessage(subject=f"[RZDO-EWS] {subject}", body=body,
                     from_email=settings.DEFAULT_FROM_EMAIL, to=to).send()
    except Exception:
        log.exception("mail.failed", subject=subject)


def to_admins(subject: str, body: str) -> None:
    send(subject, body, admin_emails())
