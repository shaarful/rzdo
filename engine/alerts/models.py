"""Email alerts: the Daily Digest (FR-20) and the newsletter (FR-21).

Both send approved events only.
"""
from __future__ import annotations

import secrets
from datetime import UTC, datetime, time, timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


def _token() -> str:
    return secrets.token_urlsafe(32)


class Subscription(models.Model):
    """A user's alert preferences, managed from the console's account page."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="alert_subscription",
    )
    digest_enabled = models.BooleanField(
        default=False, help_text="Receive the Daily Digest (FR-20).",
    )
    diseases = models.JSONField(
        default=list, blank=True, help_text="Canonical disease names; empty means all.",
    )
    countries = models.JSONField(default=list, blank=True, help_text="Empty means all.")
    newsletter_enabled = models.BooleanField(
        default=False, help_text="Receive the periodic newsletter (FR-21).",
    )
    unsubscribe_token = models.CharField(max_length=64, unique=True, default=_token)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"Alerts for {self.user}"


class SingletonModel(models.Model):
    """A settings row there is only ever one of, edited in Django admin."""

    class Meta:
        abstract = True

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def load(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


WEEKDAYS = [(0, "Monday"), (1, "Tuesday"), (2, "Wednesday"), (3, "Thursday"), (4, "Friday"),
            (5, "Saturday"), (6, "Sunday")]


class DigestSchedule(SingletonModel):
    """When the Daily Digest goes out (FR-20: "configurable dispatch schedule as defined by
    administrator")."""

    is_active = models.BooleanField(default=True)
    send_time = models.TimeField(default=time(6, 0), help_text="In UTC.")
    weekdays = models.JSONField(
        default=list, blank=True,
        help_text="Days to send on, 0 = Monday … 6 = Sunday. Empty means every day.",
    )
    last_sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "Daily Digest schedule"

    def __str__(self) -> str:
        return f"Daily Digest at {self.send_time:%H:%M} UTC"

    def due_at(self, now: datetime) -> datetime | None:
        """Today's dispatch time if the digest is due now and not yet sent today."""
        if not self.is_active:
            return None
        if self.weekdays and now.weekday() not in self.weekdays:
            return None
        slot = datetime.combine(now.date(), self.send_time, tzinfo=UTC)
        if now < slot:
            return None
        if self.last_sent_at and self.last_sent_at >= slot:
            return None
        return slot


class Dispatch(models.Model):
    """One sending of the digest or a newsletter: what went out, to how many people."""

    class Kind(models.TextChoices):
        DIGEST = "digest", "Daily Digest"
        NEWSLETTER = "newsletter", "Newsletter"

    kind = models.CharField(max_length=10, choices=Kind.choices)
    period_start = models.DateTimeField()
    period_end = models.DateTimeField()
    events = models.PositiveIntegerField(default=0)
    recipients = models.PositiveIntegerField(default=0)
    failures = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.get_kind_display()} {self.created_at:%Y-%m-%d %H:%M}"


class NewsletterSettings(SingletonModel):
    """FR-21: which diseases the newsletter covers and how often it goes out."""

    class Frequency(models.TextChoices):
        WEEKLY = "weekly", "Weekly"
        MONTHLY = "monthly", "Monthly"

    is_active = models.BooleanField(default=False)
    diseases = models.JSONField(
        default=list, blank=True,
        help_text="Canonical disease names the newsletter covers. Empty means all.",
    )
    frequency = models.CharField(max_length=10, choices=Frequency.choices,
                                 default=Frequency.MONTHLY)
    weekday = models.PositiveSmallIntegerField(
        choices=WEEKDAYS, default=0, help_text="For weekly newsletters.",
    )
    day_of_month = models.PositiveSmallIntegerField(
        default=1, help_text="For monthly newsletters (1–28).",
    )
    send_time = models.TimeField(default=time(7, 0), help_text="In UTC.")
    auto_send = models.BooleanField(
        default=False,
        help_text="Send the generated newsletter straight away. Off: it waits as a draft "
                  "for a moderator to add their analysis and press Send.",
    )
    last_run_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "Newsletter settings"

    def __str__(self) -> str:
        return f"{self.get_frequency_display()} newsletter"

    def period_days(self) -> int:
        return 7 if self.frequency == self.Frequency.WEEKLY else 30

    def due_at(self, now: datetime) -> datetime | None:
        if not self.is_active:
            return None
        if self.frequency == self.Frequency.WEEKLY and now.weekday() != self.weekday:
            return None
        if self.frequency == self.Frequency.MONTHLY and now.day != min(self.day_of_month, 28):
            return None
        slot = datetime.combine(now.date(), self.send_time, tzinfo=UTC)
        if now < slot or (self.last_run_at and self.last_run_at >= slot):
            return None
        return slot


class Newsletter(models.Model):
    """A periodic disease situation summary (FR-21)."""

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SENT = "sent", "Sent"

    title = models.CharField(max_length=255)
    period_start = models.DateField()
    period_end = models.DateField()
    diseases = models.JSONField(default=list, blank=True, help_text="Empty means all.")
    introduction = models.TextField(
        blank=True, help_text="The moderator's analysis, in Markdown. Shown first.",
    )
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT,
                              db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="+",
    )
    sent_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="+",
    )
    sent_at = models.DateTimeField(null=True, blank=True)
    recipients = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-period_end", "-created_at"]

    def __str__(self) -> str:
        return self.title

    @classmethod
    def default_period(cls, days: int, today=None) -> tuple:
        end = (today or timezone.localdate()) - timedelta(days=1)
        return end - timedelta(days=days - 1), end
