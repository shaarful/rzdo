"""API and RSS access for partner organisations, granted by an administrator.

A signed-in user asks for access for their organisation; an administrator approves it in
Django admin; the partner then creates a key in the console. Only a hash of the key is stored.
"""
from __future__ import annotations

import hashlib
import secrets

from django.conf import settings
from django.db import models
from django.utils import timezone

KEY_PREFIX = "rzdo_"


def hash_key(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


class PartnerAccess(models.Model):
    class Status(models.TextChoices):
        REQUESTED = "requested", "Waiting for approval"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        REVOKED = "revoked", "Revoked"

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
                                related_name="partner_access")
    organisation = models.CharField(max_length=255)
    purpose = models.TextField(help_text="What the data will be used for.")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.REQUESTED,
                              db_index=True)
    key_prefix = models.CharField(max_length=16, blank=True,
                                  help_text="The start of the current key, to recognise it.")
    key_hash = models.CharField(max_length=64, blank=True, db_index=True)
    key_created_at = models.DateTimeField(null=True, blank=True)
    last_used_at = models.DateTimeField(null=True, blank=True)
    decided_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                                   on_delete=models.SET_NULL, related_name="+")
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_note = models.TextField(blank=True)
    requested_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-requested_at"]
        verbose_name = "partner access"
        verbose_name_plural = "partner access"

    def __str__(self) -> str:
        return f"{self.organisation} ({self.user})"

    def new_key(self) -> str:
        """Create a key, replacing any earlier one. The key is shown once and never stored."""
        key = KEY_PREFIX + secrets.token_urlsafe(32)
        self.key_prefix = key[:12]
        self.key_hash = hash_key(key)
        self.key_created_at = timezone.now()
        self.save(update_fields=["key_prefix", "key_hash", "key_created_at"])
        return key

    def decide(self, status: str, user, note: str = "") -> None:
        self.status = status
        self.decided_by = user
        self.decided_at = timezone.now()
        self.decision_note = note
        if status != self.Status.APPROVED:
            self.key_hash = ""
            self.key_prefix = ""
        self.save()
