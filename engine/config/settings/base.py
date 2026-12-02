"""Settings shared by every environment. dev.py and prod.py extend this file."""
from __future__ import annotations

from pathlib import Path

import environ

from config import log_setup

# config/settings/base.py -> the engine folder
BASE_DIR = Path(__file__).resolve().parent.parent.parent

env = environ.Env(
    CRAWLER_DEFAULT_INTERVAL_SECONDS=(int, 3600),
    CRAWLER_RETRY_BACKOFF_MINUTES=(list, [1, 4, 16]),
    CRAWLER_SEMANTIC_DEDUP_THRESHOLD=(float, 0.85),
    CRAWLER_SEMANTIC_DEDUP_ENABLED=(bool, False),
    CRAWLER_SEMANTIC_MODEL=(str, "paraphrase-multilingual-MiniLM-L12-v2"),
    CRAWLER_SEMANTIC_MAX_CANDIDATES=(int, 10_000),
)
environ.Env.read_env(BASE_DIR / ".env")

CSRF_TRUSTED_ORIGINS = env.list("DJANGO_CSRF_TRUSTED_ORIGINS", default=[])

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "drf_spectacular",
    "allauth",
    "allauth.account",
    "allauth.mfa",
    "accounts.apps.AccountsConfig",
    "sources.apps.SourcesConfig",
    "raw_content.apps.RawContentConfig",
    "crawler.apps.CrawlerConfig",
    "health.apps.HealthConfig",
    "disease_keywords.apps.DiseaseKeywordsConfig",
    "llm.apps.LlmConfig",
    "events.apps.EventsConfig",
    "moderation.apps.ModerationConfig",
    "analytics.apps.AnalyticsConfig",
    "reports.apps.ReportsConfig",
    "alerts.apps.AlertsConfig",
    "cms.apps.CmsConfig",
    "partners.apps.PartnersConfig",
    "demo.apps.DemoConfig",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    # Serves the admin and dashboard static files under gunicorn, where DEBUG is off.
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "allauth.account.middleware.AccountMiddleware",
    "accounts.middleware.AdminAccessMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        # Searched before the apps, so config/templates can override the stock admin.
        "DIRS": [BASE_DIR / "config" / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            # config is not an installed app, so its tag library is named here.
            "libraries": {"workflow": "config.templatetags.workflow"},
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

REDIS_URL = env("REDIS_URL", default="redis://localhost:6379/0")

CACHES = {
    "default": env.cache_url("REDIS_URL", default="locmemcache://"),
}

CELERY_BROKER_URL = env("CELERY_BROKER_URL", default="memory://")
CELERY_RESULT_BACKEND = env("CELERY_RESULT_BACKEND", default="cache+memory://")
CELERY_TASK_DEFAULT_QUEUE = "rzdo.default"

# Beat: poll for due sources every 30 s; check the report, digest and newsletter schedules
# every 5 minutes (their times are set in Django admin).
CELERY_BEAT_SCHEDULE = {
    "crawler-tick": {
        "task": "crawler.tasks.tick",
        "schedule": 30.0,
    },
    "reports-tick": {
        "task": "reports.tasks.tick",
        "schedule": 300.0,
    },
    "alerts-tick": {
        "task": "alerts.tasks.tick",
        "schedule": 300.0,
    },
}

# Crawler tunables
CRAWLER_DEFAULT_INTERVAL_SECONDS = env("CRAWLER_DEFAULT_INTERVAL_SECONDS")
CRAWLER_RETRY_BACKOFF_MINUTES = [int(x) for x in env("CRAWLER_RETRY_BACKOFF_MINUTES")]
CRAWLER_SEMANTIC_DEDUP_THRESHOLD = env("CRAWLER_SEMANTIC_DEDUP_THRESHOLD")
# Semantic dedup is opt-in: the model (~420 MB) is downloaded on first use.
# Enable only after running: pipenv install sentence-transformers
CRAWLER_SEMANTIC_DEDUP_ENABLED = env("CRAWLER_SEMANTIC_DEDUP_ENABLED")
CRAWLER_SEMANTIC_MODEL = env("CRAWLER_SEMANTIC_MODEL")
CRAWLER_SEMANTIC_MAX_CANDIDATES = env("CRAWLER_SEMANTIC_MAX_CANDIDATES")
# Headless browser for pages that are empty until JavaScript runs.
CRAWLER_BROWSER_ENABLED = env.bool("CRAWLER_BROWSER_ENABLED", default=True)
CRAWLER_BROWSER_TIMEOUT_SECONDS = env.int("CRAWLER_BROWSER_TIMEOUT_SECONDS", default=30)
# Following links from list pages (crawl depth 2+).
CRAWLER_MAX_PAGES_PER_RUN = env.int("CRAWLER_MAX_PAGES_PER_RUN", default=50)
CRAWLER_LINK_DELAY_SECONDS = env.float("CRAWLER_LINK_DELAY_SECONDS", default=1.0)

# False: crawls leave matched articles as "matched" and do not contact Redis.
LLM_QUEUE_ENABLED = env.bool("LLM_QUEUE_ENABLED", default=True)
LLM_QUEUE_NAME = env("LLM_QUEUE_NAME", default="rzdo.matched_articles")
LLM_DEAD_LETTER_QUEUE_NAME = env("LLM_DEAD_LETTER_QUEUE_NAME", default=f"{LLM_QUEUE_NAME}.dead")
LLM_CONSUMER_GROUP = env("LLM_CONSUMER_GROUP", default="llm-extraction")
LLM_MODEL = env("LLM_MODEL", default="gemini-3.5-flash-lite")
LLM_GCP_LOCATION = env("LLM_GCP_LOCATION", default="global")
RZDO_GCP_PROJECT = env("RZDO_GCP_PROJECT", default="")
RZDO_GCP_CREDENTIALS = env("RZDO_GCP_CREDENTIALS", default="")
LLM_MAX_ATTEMPTS = env.int("LLM_MAX_ATTEMPTS", default=3)
LLM_MAX_INPUT_CHARS = env.int("LLM_MAX_INPUT_CHARS", default=50_000)
LLM_REQUEST_TIMEOUT_SECONDS = env.int("LLM_REQUEST_TIMEOUT_SECONDS", default=300)
# Must stay above the request timeout, or a message still in progress can be reclaimed.
LLM_CLAIM_IDLE_SECONDS = env.int("LLM_CLAIM_IDLE_SECONDS", default=600)

# --- Moderation (FR-16 to FR-19) ---
# Case or death counts above this flag an event large_numbers.
EVENTS_LARGE_NUMBER_THRESHOLD = env.int("EVENTS_LARGE_NUMBER_THRESHOLD", default=1000)
# Duplicate suggestions: same disease and country, same district or within this distance,
# and dates within this many days.
MODERATION_DUPLICATE_DAYS = env.int("MODERATION_DUPLICATE_DAYS", default=7)
MODERATION_DUPLICATE_KM = env.float("MODERATION_DUPLICATE_KM", default=25.0)

EIOS_API_BASE_URL = env("EIOS_API_BASE_URL", default="")
EIOS_API_VERSION = env("EIOS_API_VERSION", default="1.0")
EIOS_TOKEN_URL = env("EIOS_TOKEN_URL", default="")
EIOS_CLIENT_ID = env("EIOS_CLIENT_ID", default="")
EIOS_CLIENT_SECRET = env("EIOS_CLIENT_SECRET", default="")
EIOS_SCOPE = env("EIOS_SCOPE", default="")
EIOS_BACKFILL_HOURS = env.int("EIOS_BACKFILL_HOURS", default=24)
EIOS_WINDOW_MINUTES = env.int("EIOS_WINDOW_MINUTES", default=60)
EIOS_PAGE_SIZE = env.int("EIOS_PAGE_SIZE", default=100)
EIOS_LINK_FETCH_WORKERS = env.int("EIOS_LINK_FETCH_WORKERS", default=16)

# --- Users (SRS v1.13 FR-01, FR-02) ---
# Sign-up, sign-in, email verification and password reset are allauth's pages under /accounts/.
# Roles are the Admin, Moderator and User groups (accounts/roles.py). Django admin keeps its own
# username sign-in page for staff. Admin-group members are staff and hold every permission
# (accounts/signals.py, accounts/backends.py).
AUTHENTICATION_BACKENDS = [
    "django.contrib.auth.backends.ModelBackend",
    "allauth.account.auth_backends.AuthenticationBackend",
    "accounts.backends.AdminRoleBackend",
]
ACCOUNT_LOGIN_METHODS = {"email"}
ACCOUNT_SIGNUP_FIELDS = ["email*", "password1*", "password2*"]
ACCOUNT_EMAIL_VERIFICATION = "mandatory"
ACCOUNT_LOGIN_ON_EMAIL_CONFIRMATION = True
# Where people land after signing in or out: the console's home page.
LOGIN_REDIRECT_URL = env("CONSOLE_URL", default="/")
ACCOUNT_LOGOUT_REDIRECT_URL = LOGIN_REDIRECT_URL

# Verification and password-reset emails. The default prints them to the console.
# For SMTP: EMAIL_URL=smtp+tls://user:password@smtp.example.org:587
# Django 6.1 configures mail through MAILERS; the separate EMAIL_* settings are deprecated.
_email = env.email_url("EMAIL_URL", default="consolemail://")
_smtp_options = {
    "host": _email.get("EMAIL_HOST"),
    "port": _email.get("EMAIL_PORT"),
    "username": _email.get("EMAIL_HOST_USER"),
    "password": _email.get("EMAIL_HOST_PASSWORD"),
    "use_tls": _email.get("EMAIL_USE_TLS"),
    "use_ssl": _email.get("EMAIL_USE_SSL"),
}
MAILERS = {
    "default": {
        "BACKEND": _email["EMAIL_BACKEND"],
        # Only the SMTP backend takes connection options.
        "OPTIONS": (
            {key: value for key, value in _smtp_options.items() if value not in (None, "")}
            if _email["EMAIL_BACKEND"].endswith("smtp.EmailBackend")
            else {}
        ),
    },
}
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="RZDO-EWS <no-reply@localhost>")

# Two-factor sign-in with an authenticator app, plus one-time recovery codes.
MFA_SUPPORTED_TYPES = ["totp", "recovery_codes"]
MFA_TOTP_ISSUER = "RZDO-EWS"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

# Uploaded and generated files: situation report PDFs, news images.
MEDIA_URL = "/media/"
MEDIA_ROOT = env.path("MEDIA_ROOT", default=BASE_DIR / "media")

# Monitoring: /health/metrics answers only with "Authorization: Bearer <METRICS_TOKEN>".
METRICS_TOKEN = env("METRICS_TOKEN", default="")
# Seconds the public dashboard API keeps a computed answer (0: no caching).
ANALYTICS_CACHE_SECONDS = env.int("ANALYTICS_CACHE_SECONDS", default=60)

# The address people reach the console at, for links in emails.
PUBLIC_BASE_URL = env("PUBLIC_BASE_URL", default="http://localhost:5173")
# Send the Daily Digest even to subscribers with no new events (default: skip them).
ALERTS_SEND_EMPTY_DIGEST = env.bool("ALERTS_SEND_EMPTY_DIGEST", default=False)

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = [BASE_DIR / "config" / "static"]

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 50,
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    # Public endpoints are open to anyone, so limit how fast one client can call them.
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.AnonRateThrottle"],
    "DEFAULT_THROTTLE_RATES": {
        "anon": env("API_ANON_RATE", default="120/minute"),
        "partner": env("API_PARTNER_RATE", default="600/minute"),
    },
}

# --- Administration pages: /admin/, /crawl/, /llm/ (accounts/middleware.py) ---
# Staff must sign in with a second factor. prod.py turns this on by default.
ADMIN_REQUIRE_MFA = env.bool("ADMIN_REQUIRE_MFA", default=False)
# Comma-separated networks allowed to open them, e.g. the FAO network and VPN ranges.
# Empty: no network restriction.
ADMIN_ALLOWED_NETWORKS = env.list("ADMIN_ALLOWED_NETWORKS", default=[])
# Proxies in front of Django that append to X-Forwarded-For (2 in the Docker set-up: the
# server's nginx and the console's). 0: use the connecting address.
TRUSTED_PROXY_COUNT = env.int("TRUSTED_PROXY_COUNT", default=0)
if TRUSTED_PROXY_COUNT:
    # API rate limits count per visitor, not per proxy.
    REST_FRAMEWORK["NUM_PROXIES"] = TRUSTED_PROXY_COUNT

# The OpenAPI schema the console's TypeScript types are generated from:
#   python manage.py spectacular --file ../console/src/api/schema.yaml
SPECTACULAR_SETTINGS = {
    "TITLE": "RZDO-EWS API",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "ENUM_NAME_OVERRIDES": {
        "EventStatusEnum": "events.models.Event.Status",
        "DuplicateStatusEnum": "moderation.models.DuplicateCandidate.Status",
        "ReportStatusEnum": "reports.models.SituationReport.Status",
        "NewsletterStatusEnum": "alerts.models.Newsletter.Status",
        "NewsStatusEnum": "cms.models.NewsArticle.Status",
    },
}

# Structured logs: JSON lines in production (timestamp, level, service, event, error code,
# stack trace), readable lines locally. SERVICE_NAME tells the processes apart.
LOGGING = log_setup.configure(
    log_format=env("LOG_FORMAT", default="console"),
    level=env("LOG_LEVEL", default="INFO"),
    service=env("SERVICE_NAME", default=log_setup.guess_service()),
)
