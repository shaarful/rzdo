# RZDO-EWS System Administrator Guide

For the people who install, configure, monitor and back up the Regional Zoonotic Disease Observatory and Early Warning System. Covers SRS §2.5: installation, configuration, deployment, monitoring, and backup and restore.

## 1. What runs where

RZDO-EWS is one code base deployed as several processes from two images:

| Process | Image | Does |
|---|---|---|
| `engine` (gunicorn) | engine | API, Django admin, sign-in pages, crawl and LLM dashboards |
| `celery-worker` | engine | scheduled crawls, situation reports, Daily Digest and newsletter emails |
| `celery-beat` | engine | the clock that starts those jobs (exactly one) |
| `llm-worker` | engine | Gemini extraction of crawled articles from the Redis queue |
| `console` (nginx) | console | the web interface; in Docker Compose it also forwards Django's paths |
| `rzdodb` / `postgres` | postgis/postgis:18-3.6 | PostgreSQL database |
| `redis` | redis:7 | queue between crawler and LLM worker; Celery's broker |

Work flows: sources → crawler → keyword filter and duplicate checks → Redis queue → LLM extraction → pending events → moderators → approved events → dashboard, reports, emails.

## 2. Installation

### 2.1 One server with Docker Compose

Requirements: Ubuntu 26.04 LTS (or any Linux with Docker 25+ and the Compose plugin), 4 CPUs, 8 GB RAM, 100 GB disk, a host name with a TLS certificate.

```sh
git clone <repository> /opt/rzdo && cd /opt/rzdo
cp .env.example .env          # then fill it in: section 3
mkdir -p secrets && cp <vertex-ai-key>.json secrets/gcp-key.json && chown 1000 secrets/gcp-key.json
docker compose --profile scheduler --profile llm up -d --build
docker compose exec engine python manage.py createsuperuser
```

Install `nginx/host-rzdo.conf` as the server's own nginx site, change the host name, and run Certbot for HTTPS. The containers listen only on 127.0.0.1.

### 2.2 Kubernetes

See `k8s/README.md`. In short: build and push both images, fill in the ConfigMap, the Secrets and the ingress host, then `kubectl apply -k k8s/`.

### 2.3 After installing

1. Sign in at `/accounts/login/` with the superuser, then set up two-factor sign-in when asked (section 4.2).
2. In **Admin → Disease keywords**, enter the diseases and their keywords (English and regional languages).
3. In **Admin → Sources**, add sources. Press **Run now** on each and turn on **Crawl on schedule** only after the run succeeds. WHO-EIOS boards are added from the crawl dashboard (`/crawl/`).
4. Set the Daily Digest schedule, newsletter settings and report schedules (section 3.3).
5. Add disease background texts (**Admin → Disease profiles**), used in reports and newsletters.
6. Promote moderators: **Admin → Users → (user) → Groups → Moderator**.

## 3. Configuration

### 3.1 Environment (`.env` or the ConfigMap and Secret)

| Setting | Meaning |
|---|---|
| `DJANGO_SECRET_KEY` | Long random value (`openssl rand -hex 32`). Changing it signs everyone out. |
| `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS` | The host name(s) people use. |
| `POSTGRES_*` / `DATABASE_URL` | Database credentials. |
| `EMAIL_URL`, `DEFAULT_FROM_EMAIL` | SMTP for verification, password reset, digests and newsletters, e.g. `smtp+tls://user:pass@smtp.example.org:587`. |
| `PUBLIC_BASE_URL` | The address of the console, used in email links. |
| `RZDO_GCP_PROJECT`, `RZDO_GCP_CREDENTIALS`, `LLM_MODEL` | Gemini on Vertex AI. |
| `EIOS_*` | WHO-EIOS API access. |
| `LLM_QUEUE_ENABLED` | `True` once Redis and the LLM worker run. |
| `ADMIN_REQUIRE_MFA` | Two-factor sign-in for staff (default on in production). |
| `ADMIN_ALLOWED_NETWORKS` | Networks allowed to open `/admin/`, `/crawl/`, `/llm/` (FAO network, VPN). |
| `TRUSTED_PROXY_COUNT` | Proxies in front of Django: 2 with Docker Compose and host nginx, 1 behind a Kubernetes ingress. |
| `LOG_FORMAT`, `LOG_LEVEL` | `json` in production. |
| `METRICS_TOKEN` | Enables `/health/metrics` for Prometheus. |
| `API_ANON_RATE`, `API_PARTNER_RATE` | API rate limits. |
| `ANALYTICS_CACHE_SECONDS` | How long the dashboard keeps an answer (60). |
| `DJANGO_SECURE_HSTS_SECONDS` | Raise to 31536000 once HTTPS is settled. |

### 3.2 Crawler

Per source (Admin → Sources): URL, type (News/HTML, RSS, WHO-EIOS), how often, depth (single article or list of articles), language, and keywords for that source only. A source that fails is retried after 1, 4 and 16 minutes, then marked unavailable until you reset it. Changing a source's URL or type requires a new test run before it is scheduled again.

### 3.3 Schedules (Django admin)

| Admin page | Controls |
|---|---|
| Email alerts → Daily Digest schedule | send time (UTC), days, on or off |
| Email alerts → Newsletter settings | diseases covered, weekly or monthly, day and time, automatic sending or drafts for moderators |
| Situation reports → Report schedules | name, diseases, countries, daily/weekly/monthly, period covered |
| Content → News articles, Help articles | landing page news and status updates; help centre |

Schedules need the Celery worker and beat running (`--profile scheduler`).

### 3.4 Users and roles

| Role | Can |
|---|---|
| User (everyone who signs up) | dashboard, downloads, email alerts, request partner access |
| Moderator | the above, plus the moderation queue, editing and approving events, generating reports, writing newsletters |
| Admin | everything, including Django admin, the crawl and LLM dashboards, escalated events and reopening decisions |

Roles are the Django groups `User`, `Moderator` and `Admin`. Deactivate a user instead of deleting them: their moderation history must stay (FR-19).

Partner organisations ask for API access from their account page; approve, reject or revoke under **Admin → Partners**.

## 4. Security tasks

### 4.1 Before go-live

Follow the checklist in `docs/security.md`.

### 4.2 Two-factor sign-in

Staff are sent to set up an authenticator app (Google Authenticator, Microsoft Authenticator, FreeOTP…) on their first visit to an admin page, and keep the recovery codes somewhere safe. If someone loses their phone: in **Admin → Authenticators**, delete their TOTP authenticator; they set up a new one at their next sign-in.

## 5. Monitoring

| What | Where |
|---|---|
| Liveness | `GET /health/` |
| Readiness (database, cache, Redis) | `GET /health/ready/` (HTTP 503 when something is down) |
| Metrics for Prometheus | `GET /health/metrics` with `Authorization: Bearer <METRICS_TOKEN>` |
| Crawls, live | `/crawl/` |
| LLM extraction totals and failures | `/llm/` |
| Moderation backlog | the badge in the console, or `rzdo_events{status="pending"}` |
| Logs | `docker compose logs -f <service>` or `kubectl logs`; JSON lines with `service`, `level`, `event`, `exception` |

Suggested alerts: readiness failing for 5 minutes; `rzdo_last_crawl_age_seconds` above two hours; `rzdo_llm_dead_letters` rising; `rzdo_sources_unavailable` above 0 for a day; pending events above 200.

Check the speed targets with `python manage.py check_performance` (add `--sample 20000` to test with synthetic data that is rolled back).

## 6. Backup and restore

### 6.1 Docker Compose

`scripts/backup.sh` writes a database dump and a copy of the media files (report PDFs, news images), keeping 14 days. Schedule it nightly:

```
15 2 * * * cd /opt/rzdo && scripts/backup.sh /var/backups/rzdo >> /var/log/rzdo-backup.log 2>&1
```

Copy `/var/backups/rzdo` to another machine as well.

Restore (replaces the current data):

```sh
docker compose stop engine celery-worker celery-beat llm-worker
scripts/restore.sh /var/backups/rzdo/rzdo-db-<stamp>.dump /var/backups/rzdo/rzdo-media-<stamp>.tar.gz
docker compose up -d
```

### 6.2 Kubernetes

The `db-backup` CronJob writes a nightly dump to the `backups` volume. Restore:

```sh
kubectl -n rzdo scale deploy engine celery-worker celery-beat llm-worker --replicas=0
kubectl -n rzdo cp rzdo-db-<stamp>.dump postgres-0:/tmp/restore.dump
kubectl -n rzdo exec postgres-0 -- sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner /tmp/restore.dump'
kubectl apply -k k8s/
```

Test a restore on a spare machine at least once a quarter.

## 7. Upgrades

Docker Compose: `git pull && docker compose --profile scheduler --profile llm up -d --build` (the `migrate` service runs first). Kubernetes: see `k8s/README.md`. Read the release notes for new settings first.

## 8. Troubleshooting

| Symptom | Check |
|---|---|
| Articles stay "matched", never extracted | `LLM_QUEUE_ENABLED`, Redis up, `llm-worker` logs, Vertex AI key |
| No scheduled crawls | Celery worker and beat running; the source is **Crawl on schedule** and not unavailable |
| Emails not arriving | `EMAIL_URL`; **Admin → Dispatches** shows recipients and failures |
| Admin pages give 403 | `ADMIN_ALLOWED_NETWORKS` and `TRUSTED_PROXY_COUNT` |
| A source cannot be scheduled | It has not passed a test run since its URL or type last changed: press **Run now** |
