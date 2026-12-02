"""Structured logs (project NFR): one JSON object per line with the timestamp, level, service,
logger, event, any error code and the stack trace. LOG_FORMAT=console gives readable lines
for local work.

Both Django's own logging and structlog's loggers go through the same formatter.
"""
from __future__ import annotations

import sys

import structlog


def guess_service(argv: list[str] | None = None) -> str:
    """Which process this is, from how it was started: engine (web), celery-worker,
    celery-beat or llm-worker. SERVICE_NAME overrides it."""
    args = " ".join(argv if argv is not None else sys.argv)
    if "run_llm_worker" in args:
        return "llm-worker"
    if "celery" in args:
        return "celery-beat" if " beat" in args else "celery-worker"
    return "engine"


def _add_service(service: str):
    def processor(logger, method_name, event_dict):
        event_dict.setdefault("service", service)
        return event_dict

    return processor


def configure(*, log_format: str, level: str, service: str) -> dict:
    """Configure structlog and return the LOGGING dict for Django settings."""
    shared = [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_log_level,
        structlog.stdlib.add_logger_name,
        structlog.processors.TimeStamper(fmt="iso", utc=True),
        _add_service(service),
    ]
    structlog.configure(
        processors=[
            *shared,
            structlog.stdlib.PositionalArgumentsFormatter(),
            structlog.processors.StackInfoRenderer(),
            structlog.stdlib.ProcessorFormatter.wrap_for_formatter,
        ],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=True,
    )
    if log_format == "json":
        # Stack traces as data, without local variables (they can hold secrets).
        tracebacks = structlog.processors.ExceptionRenderer(
            structlog.tracebacks.ExceptionDictTransformer(show_locals=False),
        )
        renderer = [tracebacks, structlog.processors.JSONRenderer()]
    else:
        renderer = [structlog.dev.ConsoleRenderer()]
    return {
        "version": 1,
        "disable_existing_loggers": False,
        "formatters": {
            "structured": {
                "()": structlog.stdlib.ProcessorFormatter,
                "foreign_pre_chain": shared,
                "processors": [
                    structlog.stdlib.ProcessorFormatter.remove_processors_meta,
                    *renderer,
                ],
            },
        },
        "handlers": {
            "console": {"class": "logging.StreamHandler", "formatter": "structured"},
        },
        "root": {"handlers": ["console"], "level": level},
        "loggers": {
            # Request logs from Django duplicate gunicorn's access log.
            "django.server": {"level": "WARNING"},
        },
    }
