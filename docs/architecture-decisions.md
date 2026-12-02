# RZDO-EWS architecture decisions

Aligned with SRS v1.13. This file is the main record of how the system is built and why. Update it whenever a decision changes. A copy is kept in the RZDO-EWS claude.ai project. The build order is in `docs/roadmap.md`.

## Background

- **24 Nov 2026:** there is no vendor. The whole system is developed in-house.
- **24 Nov 2026:** the repository was restructured from a crawler-only service into the whole system (`engine/` + `console/`).
- **25 Nov 2026:** deployment files moved from an `ops/` folder to the repository root.
- **1 Dec 2026:** the SRS document moved out of the repository, to be kept with the other project documents.
- **2 Dec 2026:** build order fixed in `docs/roadmap.md`. GeoDjango and PostGIS are deferred to its phase 10; until then events use plain latitude/longitude and place names.

## Codebase

One repository with two code folders plus deployment files at the root:

| Path | What |
|---|---|
| `engine/` | Django 6 + DRF. All backend logic for all five parts (crawler, LLM, moderation, dashboard APIs, alert email) plus user management. Settings package is `engine/config/` (was `core/`). |
| `console/` | React 19 + Vite 8 + TypeScript 6 + OpenLayers 10 + TanStack Query + React Router 8. Public dashboard and moderator screens. |
| `compose.yml`, `.env.example` | Docker Compose stack (services `rzdodb`, `migrate`, `engine`, `console`, plus `redis`, `celery-worker`, `celery-beat`, `llm-worker` behind profiles). `.env` at the root is for Docker; `engine/.env` is separate, for local `runserver`. |
| `nginx/` | `console.conf` (nginx inside the console image) and `host-rzdo.conf` (the server's own nginx, HTTPS). |
| `secrets/` | Not committed. `gcp-key.json` for Vertex AI. |
| `k8s/` | Later: Kubernetes manifests. |
| `docs/` | Architecture record (this file), roadmap, design documents (e.g. `m5-moderation-design.md`). |

**Modular monolith.** The SRS lists five microservices. They are built as apps of one Django project and deployed as separate processes from one image. The SRS needs a note saying so.

**Django apps** sit directly under `engine/`, with no `apps/` subfolder, so existing imports did not change.

| App | Status | SRS |
|---|---|---|
| `accounts` | Built | FR-01, FR-02 |
| `sources`, `disease_keywords`, `crawler`, `raw_content` | Built | FR-03 to FR-06 |
| `llm` | Built | FR-07 to FR-10 |
| `health` | Built | liveness probe |
| `moderation`, `events` | To do (roadmap phases 2–4) | FR-16 to FR-19 |
| `analytics` | To do (phase 5; geo parts in phase 10) | FR-11 to FR-14 |
| `alerts` | To do (phases 6 and 8) | FR-20, FR-21 |
| `reports` | To do (phase 7) | FR-15 |
| `cms` | To do (phase 9) | §3.7 |

**Dependencies go one way only:** accounts → sources / disease_keywords → crawler → raw_content → llm → moderation → events → analytics / alerts / reports. `crawler` never imports `llm`. Following this keeps every app easy to split out later. (The M5 design draft proposes llm → events → moderation instead; not yet decided.)

## How the parts communicate

- **Crawler → LLM:** a Redis stream (`rzdo.matched_articles`). If Gemini is slow or down, articles wait in the queue.
- **LLM → moderation → events → dashboard, alerts, reports:** the shared PostgreSQL database (PostGIS from roadmap phase 10). Work moves on through status fields (an extraction becomes a pending event; a moderator makes it approved). Apps do not call each other over HTTP.
- **Console ↔ engine:** REST API at `/api/v1/...` on the same domain, using Django's session cookie. No JWT and no CORS. Changing requests send Django's CSRF token, read from its cookie.
- **API types:** drf-spectacular writes the OpenAPI schema (`manage.py spectacular`); `npm run gen:api` (openapi-typescript) turns it into TypeScript types for the console.

Only approved events reach the dashboard, Daily Digest and situation reports. Nothing unmoderated is shown to the public.

## Processes

| Process | Started by | Does |
|---|---|---|
| gunicorn (`engine`) | browser requests | API, Django admin, crawl and LLM dashboards |
| Celery beat | clock | starts crawls, digests, scheduled reports |
| Celery worker | beat or API | crawls, emails, PDFs |
| LLM worker | items on the Redis stream | Gemini extraction (Vertex AI) |
| nginx (`console`) | browser | serves the React build, proxies Django's paths |

## Serving the console

- **Development:** Vite dev server on port 5173, proxying `/api`, `/admin`, `/accounts`, `/crawl`, `/llm`, `/health` and `/static` to Django on port 8000. Developers open only port 5173.
- **Production:** multi-stage Docker build (Node builds the app, then the files are copied into nginx). The nginx config comes from the root `nginx/` folder as a second build context named `nginx-conf` (not `nginx`, which BuildKit could confuse with the `nginx` base image). Unknown paths fall back to `index.html` for React Router. Hashed files in `/assets/` are cached for a year; `index.html` is never cached.
- **Route:** browser → server nginx (HTTPS, `host-rzdo.conf`) → 127.0.0.1:8100 → console container (nginx) → engine:8000 (gunicorn).
- A new Django path that the browser opens directly must be added to `nginx/console.conf` and to `ENGINE_PATHS` in `console/vite.config.ts`.

## User management: entirely Django

- **Self-service pages** (sign-up, sign-in, sign-out, email verification, password reset) are django-allauth template pages under `/accounts/`. Sign-in is by email; email verification is mandatory. These pages still need styling to match the console.
- **Roles** are the `Admin`, `Moderator` and `User` Django groups, created by a migration. A user's role is their highest group, and superusers count as `Admin`. Everyone who signs up gets `User`. Admins promote moderators in Django admin.
- **User model:** Django's default `auth.User` is kept, because existing migrations already reference it. Switching to a custom user model would mean resetting the database.
- **API permissions:** `accounts.permissions.IsModerator` and `IsSystemAdmin` return HTTP 403 outside the role (FR-02). Every API view names its role; `IsAuthenticated` (the DRF default) is not enough, because anyone can sign up. `/api/v1/sources/` is `IsSystemAdmin`.
- **Django pages** (`/crawl/`, `/llm/`) use `accounts.decorators.role_required(ADMIN)`: visitors go to the sign-in page, signed-in users outside the role get 403.
- **The groups drive Django's own flags.** Joining the `Admin` group makes a user staff, and leaving it takes staff away (superusers keep it) (`accounts/signals.py`). `accounts.backends.AdminRoleBackend` gives the `Admin` role every Django permission, so the group itself carries no permission list. A user ticked as staff by hand but outside the `Admin` group keeps only the Django admin permissions given to them; their role is still `User` and they cannot open `/crawl/` or `/llm/`.
- **The console** only calls `GET /api/v1/me/`, which returns `authenticated`, `email`, `name` and `role` (also for visitors, with `authenticated: false`), and links to `/accounts/login/?next=...`. It never handles passwords.
- **Email** goes through Django 6.1 `MAILERS`, built from `EMAIL_URL`. The default prints emails to the console.
- **Django admin** (`/admin/`) is for staff only and keeps its own username sign-in. MFA and a restriction to the FAO network or VPN are still to be added.
- If the sign-in pages later need to be React screens, allauth's headless mode allows that with no backend change.

## Where things are managed

| URL | Who | For |
|---|---|---|
| `/` | public users, moderators | the console: dashboard, moderation |
| `/accounts/` | everyone | sign-up, sign-in, passwords |
| `/admin/` | System Administrator | users and roles, sources, keywords, digest schedule, content, audit trail (read-only) |
| `/crawl/`, `/llm/` | System Administrator (`Admin` role) | existing crawl and LLM monitoring dashboards |

## Versions (Nov 2026)

Engine: Python 3.13 (SRS target 3.14), Django 6.1, DRF 3.18, django-allauth 65, Celery 5.7, redis-py 8, google-genai 3.6. Console: React 19.3, Vite 8.3, TypeScript 6.0, React Router 8.5, TanStack Query 5, OpenLayers 10.11, ESLint 10.

TypeScript 7 is out, but typescript-eslint and openapi-typescript do not support it yet, so the console stays on 6.0. Python moves to 3.14 once it is on the development machines.
