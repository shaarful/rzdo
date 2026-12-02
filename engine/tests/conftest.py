"""Shared test setup."""
from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def _queue_on_by_default(settings):
    """Tests get the default, whatever LLM_QUEUE_ENABLED says in a developer's own .env."""
    settings.LLM_QUEUE_ENABLED = True


@pytest.fixture(autouse=True)
def _no_redis_cache(settings):
    """Tests never need Redis: allauth's rate limits and other cache users get local memory."""
    settings.CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}


@pytest.fixture(autouse=True)
def _no_analytics_cache(settings):
    """Each test sees its own data; test_hardening checks the cache itself."""
    settings.ANALYTICS_CACHE_SECONDS = 0
