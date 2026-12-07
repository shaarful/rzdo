# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This repository is the **whole Regional Zoonotic Disease Observatory and Early Warning System (RZDO-EWS)** described in the SRS, `RZDO_EWS_SRS_v1.13.docx`. It is built in-house by one developer (no vendor). The five parts are the crawler, LLM extraction, moderation, the dashboard and email alerts, plus user management and content management. The SRS is not in the repository; on the development machine it is in `D:\Documents\RZDO\`, which is set up as an extra working directory.

The SRS is the authoritative requirements document. Read it before making architectural decisions. Crawler: FR-03 to FR-06 (§3.2). LLM: FR-07 to FR-10 (§3.3). Dashboard: FR-11 to FR-15 (§3.4). Moderation: FR-16 to FR-19 (§3.5). Email alerts: FR-20, FR-21 (§3.6). Users: FR-01, FR-02 (§3.1). Content: §3.7.

**Scope boundaries (SRS v1.13):** alerts go out by email (Daily Digest) and newsletter only — no SMS or WhatsApp. Social media is not ingested: for EIOS items whose source is social media, only the text EIOS supplies is kept and the original link is never fetched. Predictive modelling and disease risk scoring are out of scope.

## Repository Layout

`docs/architecture-decisions.md` records how the system is built and why; `docs/roadmap.md` is the build order (GeoDjango and PostGIS are deferred to its phase 10: do not add them earlier). Read it before changing the structure, and update it when a decision changes.

- `engine/` — Django 6 + DRF. One Django project (`engine/config/`: settings, urls, celery), one app per module: `accounts`, `sources`, `disease_keywords`, `crawler`, `raw_content`, `llm`, `events`, `moderation`, `analytics`, `reports`, `alerts`, `cms`, `partners`, `health`, and `demo` (`manage.py seed_demo`: fixed sample data for an empty database only). Shared helpers in `config/` (`rich_text.py`, `mail.py`, `log_setup.py`). Tests are pytest (`pipenv run pytest` from `engine/`; `manage.py test` finds none); shared builders in `tests/factories.py`. Run every `manage.py`, `pipenv` and `celery -A config` command from `engine/`.
- `console/` — React 19 + Vite + TypeScript + MUI (theme in `src/theme.ts`) + OpenLayers + TanStack Query + React Router. Public dashboard and moderator screens, organized by feature under `src/features/`. It talks to the engine only through `/api/v1/` (`src/api/client.ts`); API types are generated from the engine's OpenAPI schema (`npm run gen:api`). End-to-end tests: `npm run e2e` (Playwright in `console/e2e/`; it starts the engine on a fresh SQLite database seeded with `seed_demo`, and Vite; set `E2E_PYTHON` to the engine's Python, e.g. `pipenv --py`).
- Root deployment files — `compose.yml` (run from the repository root), `.env.example` (Docker settings; copy to `.env` at the root; `engine/.env` is separate, for local `runserver`), `secrets/` (not committed), `nginx/console.conf` (the console container: serves the React build, proxies `/api`, `/admin`, `/accounts`, `/crawl`, `/llm`, `/health`, `/static`, `/media` to the engine), `nginx/host-rzdo.conf` (the server's own nginx), `k8s/` (Kubernetes manifests; the ingress routes the same paths), `scripts/` (backup and restore), `.github/workflows/ci.yml`. Docs: `docs/security.md`, `docs/uat-plan.md`, user guides in `docs/guides/`. When adding a Django path the browser opens directly, add it to `nginx/console.conf` and to `ENGINE_PATHS` in `console/vite.config.ts`.

**Modular monolith.** The SRS lists five microservices; they are built as Django apps in one codebase and deployed as separate processes from one image (gunicorn, Celery worker, Celery beat, LLM worker). Keep each app splittable: dependencies go one way only — accounts → sources/disease_keywords → crawler → raw_content → llm → events → moderation, and events → analytics → reports → alerts (cms, partners last). `crawler` must never import `llm`, and `llm` never imports `events` (it sends the `extraction_saved` signal; `events` sends signals `moderation` listens to); the LLM worker gets articles only through the Redis stream. Later stages hand work on through database status fields (pending → approved), not HTTP calls between apps.

**Users (FR-01, FR-02).** Entirely Django: django-allauth pages under `/accounts/` (email sign-in, mandatory email verification, password reset) and Django admin for user and role management. Roles are the `Admin`, `Moderator` and `User` groups (`accounts/roles.py`; DRF permissions in `accounts/permissions.py`). Admin MFA and the admin network limit are in `accounts/middleware.py`. The console never handles passwords: it calls `GET /api/v1/me/` and links to `/accounts/login/?next=...`. The user model is Django's default `auth.User` (existing migrations already reference it); role data lives in groups.

## Crawler Scope and Responsibilities

What the crawler must do (per SRS §3.2):

- **Source-agnostic ingestion:** Pull from any administrator-configured URL, auto-detecting whether it's a news portal, RSS feed, or bulletin.
- **Per-source admin interface:** CRUD on sources with per-source crawl frequency, depth, content type, and keyword-filter overrides. New sources must be test-crawled and validated before activation.
- **Configurable per-source scheduling:** Honor each source's interval; do not crawl early.
- **Keyword filtering against active disease list:** Only matched content goes downstream. The active disease list lives in the `DiseaseKeyword` table (admin / DRF); the extraction fields are fixed by FR-09.
- **Duplicate suppression:** Multi-layer — URL fingerprinting → content hash → semantic similarity (default threshold ≥ 0.85). Duplicates are linked to the original and audit-logged.
- **Multilingual retrieval:** Support South Asian regional languages during crawling and search; do not drop non-English content.
- **Raw store:** Persist `(URL, title, body, metadata, timestamp)` with provenance before any downstream processing.
- **Error handling:** Retry failed sources up to 3 times with exponential back-off at **1, 4, and 16 minutes**, then mark temporarily unavailable.
- **Authenticated feed:** Also pulls from EIOS (WHO Epidemic Intelligence from Open Sources) via its API/RSS on schedule.

Hand-off contract: keyword-matched raw content must reach the LLM processing pipeline **within 60 seconds** of a crawl cycle being triggered.

## Non-Functional Targets

- **Throughput:** ≥ 10,000 articles/day across all configured sources (project target; SRS v1.13 has no separate NFR section).
- **Constraint:** Only publicly accessible or authenticated sources may be ingested (SRS §1.2 scope, F-01). No anti-bot circumvention.
- **Logging:** Structured JSON logs with timestamp, service, error code, stack trace. All moderation/duplicate decisions are audit-logged.
- **Health:** Expose a `/health` endpoint for liveness/readiness probes.
- **Style:** PEP 8; unit test coverage target ≥ 80% for backend services.

## Tech Stack (per SRS §2.4)

- **Runtime:** Python 3.14+ on Linux (Ubuntu 26.04 LTS) in the production target. The local `Pipfile` currently pins **3.13.3** — confirm with the user before bumping to 3.14 since CPython 3.14 may not be released yet on their dev machine.
- **Framework:** Django 6.x + Django REST Framework + django-allauth (engine); React 19 + Vite + TypeScript + MUI + OpenLayers (console).
- **Database:** PostgreSQL 18+ with PostGIS 3.x (raw-content store lives here; geospatial fields are populated downstream by LLM extraction).
- **Message queue:** Redis Streams (in use) or Apache Kafka (at-least-once delivery) for handing matched content to the LLM service. The SRS does not fix the queue technology.
- **LLM:** Gemini on Vertex AI (decided Nov 2026, SRS §3.3 Option 2). The SRS keeps the on-prem fine-tuned option selectable at deployment, so keep the provider behind `llm/gemini.py`.
- **Deployment:** Docker + Kubernetes 1.28+, on-prem target.

## Environment Setup

```powershell
cd engine
pipenv install          # Install dependencies
pipenv install --dev    # Install dev dependencies
pipenv shell            # Activate virtual environment
```

Dependencies are declared in `engine/Pipfile`; add new ones there. Console dependencies are in `console/package.json` (`cd console; npm install; npm run dev`).

## Architecture Notes for Future Work

When the codebase grows, the crawler naturally decomposes into:

1. **Source registry** — DB-backed list of configured URLs with per-source config (admin CRUD via DRF).
2. **Scheduler** — fires crawl jobs per source's interval; respects back-off state.
3. **Fetchers** — pluggable per content type: generic HTML, RSS/Atom, EIOS API.
4. **Extractor** — pulls main text body from fetched pages (e.g., trafilatura/readability).
5. **Keyword filter** — matches against the active disease list.
6. **Dedup pipeline** — URL fingerprint → content hash → semantic similarity (chained in this order).
7. **Raw store** — Postgres tables for raw records and provenance.
8. **Outbound publisher** — pushes matched records onto the queue for the LLM service.
9. **Observability** — structured logs, `/health`, retry/back-off state, dead-letter queue.

## Open Questions

SRS v1.13 no longer carries a TBD list. Status of the earlier TBD items:

- TBD-01 (open): final regional language list beyond the initial South Asian set. SRS FR-07 says "common South Asian languages".
- TBD-02 (resolved): disease list is the `DiseaseKeyword` table.
- TBD-03 (resolved): extraction fields are fixed by SRS FR-09 (20 fields; null when not found).
- TBD-04 (resolved): Gemini API on Vertex AI; the SRS keeps the on-prem option selectable at deployment.
