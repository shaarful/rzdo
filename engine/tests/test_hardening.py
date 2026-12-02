"""Phase 12: readiness, metrics, structured logs, dashboard caching, deployment settings."""
import io
import json
import logging
import os
import subprocess
import sys
from pathlib import Path

import pytest
from django.core.management import call_command

from config import log_setup
from events.models import Event
from tests import factories as f

ENGINE = Path(__file__).resolve().parent.parent


@pytest.mark.django_db
def test_readiness_checks_database_and_cache(client, settings):
    settings.LLM_QUEUE_ENABLED = False

    data = client.get("/health/ready/").json()

    assert data["status"] == "ok"
    assert data["checks"]["database"]["ok"] and data["checks"]["cache"]["ok"]


@pytest.mark.django_db
def test_readiness_fails_when_redis_is_down(client, settings):
    settings.LLM_QUEUE_ENABLED = True
    settings.REDIS_URL = "redis://127.0.0.1:1/0"

    response = client.get("/health/ready/")

    assert response.status_code == 503
    assert response.json()["checks"]["redis"]["ok"] is False


@pytest.mark.django_db
def test_metrics_need_the_token(client, settings):
    settings.LLM_QUEUE_ENABLED = False
    settings.METRICS_TOKEN = ""
    assert client.get("/health/metrics").status_code == 404

    settings.METRICS_TOKEN = "s3cret"
    assert client.get("/health/metrics", HTTP_AUTHORIZATION="Bearer wrong").status_code == 404
    f.diseases()
    f.extract(f.article(), f.ANTHRAX)
    response = client.get("/health/metrics", HTTP_AUTHORIZATION="Bearer s3cret")

    assert response.status_code == 200
    text = response.content.decode()
    assert '# TYPE rzdo_events gauge' in text
    assert 'rzdo_events{status="pending"} 1' in text
    assert "rzdo_articles_24h 1" in text


def test_json_logs_have_the_required_fields():
    config = log_setup.configure(log_format="json", level="INFO", service="llm-worker")
    formatter = logging.config.dictConfigClass(config).configure_custom(
        dict(config["formatters"]["structured"]),
    )
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(formatter)
    logger = logging.getLogger("rzdo.test")
    logger.addHandler(handler)
    try:
        try:
            raise ValueError("bad input")
        except ValueError:
            logger.exception("extraction failed", extra={"error_code": "E_LLM"})
    finally:
        logger.removeHandler(handler)

    record = json.loads(stream.getvalue().strip().splitlines()[-1])
    assert record["service"] == "llm-worker"
    assert record["level"] == "error"
    assert record["event"] == "extraction failed"
    assert "timestamp" in record
    assert record["exception"][0]["exc_type"] == "ValueError"
    assert "locals" not in json.dumps(record["exception"])


@pytest.mark.django_db
def test_dashboard_answers_are_cached_briefly(client, settings):
    settings.ANALYTICS_CACHE_SECONDS = 60
    f.diseases()
    first = client.get("/api/v1/analytics/summary/?x=cache").json()
    f.extract(f.article(), f.ANTHRAX)
    Event.objects.update(status=Event.Status.APPROVED)

    cached = client.get("/api/v1/analytics/summary/?x=cache").json()
    fresh = client.get("/api/v1/analytics/summary/?x=other").json()

    assert cached == first
    assert fresh["totals"]["events"] == 1


@pytest.mark.django_db
def test_check_performance_command():
    out = io.StringIO()
    call_command("check_performance", "--sample", "200", stdout=out)

    assert "200 approved events" in out.getvalue()
    assert Event.objects.count() == 0  # the sample was rolled back


def test_production_settings_pass_the_deployment_check():
    """manage.py check --deploy passes with the production settings a real server uses."""
    env = {
        **os.environ,
        "DJANGO_SETTINGS_MODULE": "config.settings.prod",
        "DJANGO_SECRET_KEY": "x" * 64 + "-not-a-real-key-but-long-and-random-Q9f!",
        "DJANGO_ALLOWED_HOSTS": "rzdo.example.org",
        "DATABASE_URL": "sqlite:///:memory:",
        "CELERY_BROKER_URL": "memory://",
        "DJANGO_SECURE_HSTS_SECONDS": "31536000",
        "DJANGO_SECURE_HSTS_INCLUDE_SUBDOMAINS": "True",
        "DJANGO_SECURE_HSTS_PRELOAD": "True",
        "EMAIL_URL": "smtp+tls://user:pass@smtp.example.org:587",
    }
    result = subprocess.run(
        [sys.executable, "manage.py", "check", "--deploy", "--fail-level", "WARNING"],
        cwd=ENGINE, env=env, capture_output=True, text=True, timeout=120,
    )
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.parametrize("argv,service", [
    (["gunicorn", "config.wsgi:application"], "engine"),
    (["celery", "-A", "config", "worker", "-l", "info"], "celery-worker"),
    (["celery", "-A", "config", "beat", "-l", "info"], "celery-beat"),
    (["manage.py", "run_llm_worker"], "llm-worker"),
])
def test_service_name_is_guessed_from_the_command(argv, service):
    assert log_setup.guess_service(argv) == service
