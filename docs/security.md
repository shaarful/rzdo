# RZDO-EWS security

How the system is protected, and what to check before go-live (roadmap phase 12). Keep this up to date when a protection changes.

## Access control

| Area | Protection | Where |
|---|---|---|
| Roles (FR-02) | Admin, Moderator and User groups. Every API view names its role; outside it, HTTP 403. | `accounts/permissions.py`, `accounts/roles.py` |
| Sign-in (FR-01) | allauth: email sign-in, mandatory email verification, password reset, Django's password validators. Sign-in attempts are rate-limited by allauth. | `config/settings/base.py` |
| Administrators | Two-factor sign-in (authenticator app plus recovery codes) required for staff when `ADMIN_REQUIRE_MFA` is on (default in production). Django admin's own username sign-in is replaced by allauth's. | `accounts/middleware.py` |
| Admin network | `/admin/`, `/crawl/` and `/llm/` only from `ADMIN_ALLOWED_NETWORKS` (the FAO network or VPN). The client address is read through `TRUSTED_PROXY_COUNT` proxies, so a forged `X-Forwarded-For` does not get round it. | `accounts/middleware.py` |
| Partners | API and RSS keys only after an administrator approves the organisation; only a SHA-256 hash of each key is stored; keys can be revoked. | `partners/` |
| Public data | Only moderator-approved events are served to the public, partners, emails and reports. | `analytics/queries.py` |

## Data integrity

- **Audit trail (FR-19):** moderation audit entries cannot be changed or deleted: Django refuses, and on PostgreSQL a trigger rejects every `UPDATE` and `DELETE` on `moderation_auditentry`.
- **Concurrent edits:** every moderation action carries the event's version, so two moderators cannot overwrite each other (HTTP 409).
- **User-written text:** news, help and newsletter text is Markdown, rendered on the server and cleaned with nh3 (an allow-list of tags and attributes, only `http`, `https` and `mailto` links). Django templates escape everything else.

## Transport and browser

- HTTPS only in production (`SECURE_SSL_REDIRECT`, secure session and CSRF cookies, `SameSite=Lax`). HSTS through `DJANGO_SECURE_HSTS_SECONDS` once HTTPS is settled.
- The console sends a Content Security Policy (own scripts only, OpenStreetMap tiles, YouTube no-cookie and Vimeo frames), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and refuses to be framed (`nginx/console.conf`). Django pages send `X-Frame-Options: DENY`.
- CSRF: the console sends Django's token from its cookie on every changing request. The session cookie is HTTP-only.

## Abuse and availability

- API rate limits: `API_ANON_RATE` (120 a minute per visitor) and `API_PARTNER_RATE` (600 a minute per key).
- The dashboard API keeps computed answers for `ANALYTICS_CACHE_SECONDS` (60), so heavy traffic does not reach the database.
- The crawler only fetches public or authenticated sources, honours `robots.txt` for followed links, and does not get round anti-bot measures.

## Secrets and logs

- Secrets come from the environment (`.env`, Kubernetes Secrets), never from the repository. `secrets/` is not committed.
- Logs are JSON lines without local variables in stack traces, so passwords and keys in memory do not reach the logs.
- `/health/metrics` needs `METRICS_TOKEN`; without it the endpoint does not exist.

## Checks that run automatically

- CI: ruff, the test suite (with coverage of at least 80%), the missing-migration check, `npm audit` for known vulnerabilities in the console's dependencies.
- `tests/test_hardening.py` runs `manage.py check --deploy` against the production settings.

## Before go-live

1. Set `DJANGO_SECRET_KEY`, `POSTGRES_PASSWORD`, `METRICS_TOKEN` to new random values; a real `EMAIL_URL`; `ADMIN_ALLOWED_NETWORKS` to the FAO ranges.
2. Make sure every administrator has set up two-factor sign-in.
3. Run an external scan (for example OWASP ZAP baseline against the staging site) and a dependency audit of the engine (`pip-audit -r` on `pipenv requirements`). Record the results here.
4. Raise `DJANGO_SECURE_HSTS_SECONDS` once HTTPS has worked for a week.
5. Test a restore from backup (`scripts/restore.sh`) on a spare machine.
