"""Liveness, readiness and metrics probes.

- /health/        liveness: the process answers.
- /health/ready/  readiness: the database, the cache and (when the LLM queue is on) Redis
                  answer. HTTP 503 when one does not, so the orchestrator stops sending traffic.
- /health/metrics Prometheus text for monitoring. Needs METRICS_TOKEN as a bearer token;
                  without METRICS_TOKEN set it does not exist.
"""
from __future__ import annotations

import hmac
import time

from django.conf import settings
from django.core.cache import cache
from django.db import connection
from django.http import Http404, HttpResponse, JsonResponse
from django.utils import timezone


def liveness(request) -> JsonResponse:
    return JsonResponse({"status": "ok"})


def _check_database() -> None:
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")


def _check_cache() -> None:
    cache.set("health:ping", "1", 10)
    if cache.get("health:ping") != "1":
        raise RuntimeError("cache did not return the value written")


def _check_redis() -> None:
    import redis

    redis.Redis.from_url(settings.REDIS_URL, socket_timeout=2).ping()


def readiness(request) -> JsonResponse:
    checks = {"database": _check_database, "cache": _check_cache}
    if settings.LLM_QUEUE_ENABLED:
        checks["redis"] = _check_redis
    results, ok = {}, True
    for name, check in checks.items():
        started = time.monotonic()
        try:
            check()
            results[name] = {"ok": True, "ms": round((time.monotonic() - started) * 1000, 1)}
        except Exception as exc:
            ok = False
            results[name] = {"ok": False, "error": f"{type(exc).__name__}: {exc}"[:200]}
    return JsonResponse({"status": "ok" if ok else "unavailable", "checks": results},
                        status=200 if ok else 503)


def _authorised(request) -> bool:
    token = getattr(settings, "METRICS_TOKEN", "")
    if not token:
        return False
    sent = request.META.get("HTTP_AUTHORIZATION", "").removeprefix("Bearer ").strip()
    return hmac.compare_digest(sent.encode(), token.encode())


def collect() -> list[tuple[str, str, dict, float]]:
    """(name, help, labels, value) for every metric."""
    from datetime import timedelta

    from django.db.models import Count, Max

    from crawler.models import CrawlRun
    from events.models import Event
    from llm.models import ArticleExtraction
    from moderation.models import DuplicateCandidate
    from raw_content.models import RawArticle
    from sources.models import Source

    now = timezone.now()
    day_ago = now - timedelta(days=1)
    metrics = []

    for row in Event.objects.values("status").annotate(n=Count("id")):
        metrics.append(("rzdo_events", "Events by moderation status", {"status": row["status"]},
                        row["n"]))
    metrics.append(("rzdo_duplicates_open", "Duplicate suggestions waiting", {},
                    DuplicateCandidate.objects.filter(status="open").count()))
    metrics.append(("rzdo_articles_24h", "Articles stored in the last 24 hours", {},
                    RawArticle.objects.filter(created_at__gte=day_ago).count()))
    for row in (RawArticle.objects.filter(created_at__gte=day_ago)
                .values("processing_status").annotate(n=Count("id"))):
        metrics.append(("rzdo_articles_24h_by_status", "Articles in the last 24 hours by status",
                        {"status": row["processing_status"]}, row["n"]))
    for row in ArticleExtraction.objects.values("status").annotate(n=Count("id")):
        metrics.append(("rzdo_extractions", "LLM extractions by status", {"status": row["status"]},
                        row["n"]))
    metrics.append(("rzdo_sources_active", "Sources on the schedule", {},
                    Source.objects.filter(is_active=True).count()))
    metrics.append(("rzdo_sources_unavailable", "Sources marked temporarily unavailable", {},
                    Source.objects.filter(is_temporarily_unavailable=True).count()))
    last = Source.objects.filter(is_active=True).aggregate(last=Max("last_crawled_at"))["last"]
    metrics.append(("rzdo_last_crawl_age_seconds", "Seconds since any scheduled source was "
                    "last crawled", {}, (now - last).total_seconds() if last else -1))
    metrics.append(("rzdo_crawl_runs_failed_24h", "Crawl runs that failed in the last 24 hours",
                    {}, CrawlRun.objects.filter(status="failed", started_at__gte=day_ago).count()))
    if settings.LLM_QUEUE_ENABLED:
        try:
            import redis

            client = redis.Redis.from_url(settings.REDIS_URL, socket_timeout=2)
            metrics.append(("rzdo_llm_queue_length", "Messages in the LLM stream", {},
                            client.xlen(settings.LLM_QUEUE_NAME)))
            metrics.append(("rzdo_llm_dead_letters", "Messages in the dead-letter stream", {},
                            client.xlen(settings.LLM_DEAD_LETTER_QUEUE_NAME)))
        except Exception:
            metrics.append(("rzdo_redis_up", "Redis answers", {}, 0))
    return metrics


def metrics(request) -> HttpResponse:
    if not _authorised(request):
        raise Http404
    lines, described = [], set()
    for name, help_text, labels, value in collect():
        if name not in described:
            lines += [f"# HELP {name} {help_text}", f"# TYPE {name} gauge"]
            described.add(name)
        label = ",".join(f'{k}="{v}"' for k, v in labels.items())
        lines.append(f"{name}{{{label}}} {value}" if label else f"{name} {value}")
    return HttpResponse("\n".join(lines) + "\n", content_type="text/plain; version=0.0.4")
