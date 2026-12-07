# RZDO-EWS architecture decisions

Aligned with SRS v1.13. This file is the main record of how the system is built and why. Update it whenever a decision changes. A copy is kept in the RZDO-EWS claude.ai project. The build order is in `docs/roadmap.md`.

## Background

- **24 Nov 2026:** there is no vendor. The whole system is developed in-house.
- **24 Nov 2026:** the repository was restructured from a crawler-only service into the whole system (`engine/` + `console/`).
- **25 Nov 2026:** deployment files moved from an `ops/` folder to the repository root.
- **1 Dec 2026:** the SRS document moved out of the repository, to be kept with the other project documents.
- **2 Dec 2026:** build order fixed in `docs/roadmap.md`. GeoDjango and PostGIS are deferred to its phase 10; until then events use plain latitude/longitude and place names.
- **2 Dec 2026:** roadmap phases 1 to 9 and 11 to 13 built: `events`, `moderation`, `analytics`, `reports`, `alerts`, `cms` and `partners` apps, the console screens, hardening, Kubernetes manifests and the user guides. The open M5 design questions were settled with the design's proposals (see "Moderation decisions" below).

## Codebase

One repository with two code folders plus deployment files at the root:

| Path | What |
|---|---|
| `engine/` | Django 6 + DRF. All backend logic for all five parts (crawler, LLM, moderation, dashboard APIs, alert email) plus user management. Settings package is `engine/config/` (was `core/`). |
| `console/` | React 19 + Vite 8 + TypeScript 6 + MUI 9 + OpenLayers 10 + TanStack Query + React Router 8. Public dashboard and moderator screens. |
| `compose.yml`, `.env.example` | Docker Compose stack (services `rzdodb`, `migrate`, `engine`, `console`, plus `redis`, `celery-worker`, `celery-beat`, `llm-worker` behind profiles). `.env` at the root is for Docker; `engine/.env` is separate, for local `runserver`. |
| `nginx/` | `console.conf` (nginx inside the console image) and `host-rzdo.conf` (the server's own nginx, HTTPS). |
| `secrets/` | Not committed. `gcp-key.json` for Vertex AI. |
| `k8s/` | Kubernetes manifests (kustomize); see `k8s/README.md`. |
| `scripts/` | `backup.sh` and `restore.sh` for the Docker Compose deployment. |
| `.github/workflows/ci.yml` | CI: engine lint, migration check and tests on PostgreSQL; console lint, build and `npm audit`. |
| `docs/` | Architecture record (this file), roadmap, M5 design, `security.md`, `uat-plan.md`, and the user guides in `docs/guides/`. |

**Modular monolith.** The SRS lists five microservices. They are built as apps of one Django project and deployed as separate processes from one image. The SRS needs a note saying so.

**Django apps** sit directly under `engine/`, with no `apps/` subfolder, so existing imports did not change.

| App | Status | SRS |
|---|---|---|
| `accounts` | Built | FR-01, FR-02 |
| `sources`, `disease_keywords`, `crawler`, `raw_content` | Built | FR-03 to FR-06 |
| `llm` | Built | FR-07 to FR-10 |
| `health` | Built | liveness probe |
| `events` | Built | FR-09, FR-16 |
| `moderation` | Built | FR-16 to FR-19 |
| `analytics` | Built (geo parts in phase 10) | FR-11 to FR-14 |
| `reports` | Built (maps in phase 10) | FR-15 |
| `alerts` | Built | FR-20, FR-21 |
| `cms` | Built | §3.7 |
| `partners` | Built | API and RSS access for partners (FR-02) |

**Dependencies go one way only:** accounts → sources / disease_keywords → crawler → raw_content → llm → events → moderation, and events → analytics → reports → alerts; cms and partners sit at the end. `crawler` never imports `llm`, and `llm` never imports `events`: it sends the `extraction_saved` signal after its transaction commits, and `events` listens. In the same way `events` sends `event_created` and similar signals that `moderation` listens to (audit entries, duplicate detection). Following this keeps every app easy to split out later.

Shared helpers live in `config/`: `rich_text.py` (Markdown to sanitised HTML), `mail.py` (notifications to administrators), `log_setup.py` (structured logs).

## How the parts communicate

- **Crawler → LLM:** a Redis stream (`rzdo.matched_articles`). If Gemini is slow or down, articles wait in the queue.
- **LLM → moderation → events → dashboard, alerts, reports:** the shared PostgreSQL database (PostGIS from roadmap phase 10). Work moves on through status fields (an extraction becomes a pending event; a moderator makes it approved). Apps do not call each other over HTTP.
- **Console ↔ engine:** REST API at `/api/v1/...` on the same domain, using Django's session cookie. No JWT and no CORS. Changing requests send Django's CSRF token, read from its cookie.
- **API types:** drf-spectacular writes the OpenAPI schema (`manage.py spectacular`); `npm run gen:api` (openapi-typescript) turns it into TypeScript types for the console.

Only approved events reach the dashboard, Daily Digest, newsletter, situation reports and partner feeds. Nothing unmoderated is shown to the public (`analytics.queries.approved_events`).

## Moderation decisions (2 Dec 2026)

The M5 design's open questions were settled with its proposals:

- Escalated events are approved or rejected by the Admin role; reopening approved or rejected events is for admins too.
- An event's disease must be a canonical name from the disease list; unmatched names are flagged `unknown_disease` and cannot be approved until a moderator picks one.
- Articles the LLM rejects as not a disease event are not shown to moderators.
- Duplicate suggestions: same disease and country, same district or within 25 km, dates within 7 days (`MODERATION_DUPLICATE_DAYS`, `MODERATION_DUPLICATE_KM`).
- Counts above 1,000 are flagged `large_numbers` (`EVENTS_LARGE_NUMBER_THRESHOLD`).
- When an article is extracted again, untouched pending events are refreshed (or withdrawn when the article no longer reports them); reviewed events are kept and flagged `source_updated`.
- The audit trail cannot be changed: Django refuses, and on PostgreSQL a trigger rejects `UPDATE` and `DELETE`. Users with audit entries cannot be deleted, only deactivated.

## Processes

| Process | Started by | Does |
|---|---|---|
| gunicorn (`engine`) | browser requests | API, Django admin, crawl and LLM dashboards |
| Celery beat | clock | starts crawls (every 30 s check); report, digest and newsletter schedules (every 5 min check; the times are set in Django admin) |
| Celery worker | beat or API | crawls, emails, PDFs |
| LLM worker | items on the Redis stream | Gemini extraction (Vertex AI) |
| nginx (`console`) | browser | serves the React build, proxies Django's paths |

## Console UI: MUI (7 Dec 2026)

The console moved from hand-written CSS to MUI (Material UI 9, styled with Emotion), at the developer's request, for a richer and more consistent interface. One theme (`console/src/theme.ts`) sets the colours, the type (Public Sans, bundled with the app so no font is fetched from outside) and the component defaults; screens style with the `sx` prop rather than CSS files. The Django sign-in pages copy the theme's colours by hand (`config/templates/allauth/layouts/base.html`).

- MUI and Emotion add about 130 KB (gzip) to what the browser downloads. To keep the landing page light, every page but the dashboard is loaded on first visit (`React.lazy` in `app/App.tsx`), and OpenLayers, MUI and React are built into separate files that browsers keep cached between releases (`vite.config.ts`).
- The epidemic curve stays a hand-drawn SVG and the map stays OpenLayers; MUI provides the frame, forms, tables and menus around them.
- Colours (7 Dec 2026): emerald green and amber on a pale green-white page (chosen from the demo themes; it was indigo and saffron before), with a dark scheme readers can switch to (it follows the computer's setting until they choose). Every colour is a role with a light and a dark value per theme in `console/src/palettes.ts`, served as CSS variables (MUI `cssVariables` with `colorSchemes`), so switching does not re-render the app. The chart colours have their own dark steps, checked for colour-blind readers against each scheme's panel. Newsletters always show on white, as in a mail client. The Django sign-in pages follow the same choice through `/color-scheme.js`. For the demo, readers can also pick between thirteen colour themes in blue, violet, green and yellow (palette button in the header); the sign-in pages keep the default theme's colours. The Django admin, its sign-in page and the crawl dashboard use the default colours too, with a button in their headers to switch to the earlier blue (`static/core/admin_palette.js`, remembered in the browser).
- Dropdowns are MUI menus rather than native `<select>` elements. End-to-end tests pick options by role (`combobox`, then `option`; helpers `choose` and `tick` in `console/e2e/helpers.ts`).

## Serving the console

- **Development:** Vite dev server on port 5173, proxying `/api`, `/admin`, `/accounts`, `/crawl`, `/llm`, `/health`, `/static` and `/media` to Django on port 8000. Developers open only port 5173.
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
- **Django admin** (`/admin/`) is for staff only. With `ADMIN_REQUIRE_MFA` (on by default in production) its sign-in goes through allauth, which asks for an authenticator code (allauth MFA), and staff without an authenticator must set one up first. `ADMIN_ALLOWED_NETWORKS` limits `/admin/`, `/crawl/` and `/llm/` to the FAO network or VPN; the client address is read through `TRUSTED_PROXY_COUNT` proxies (`accounts/middleware.py`).
- **The allauth pages** use an RZDO layout (`config/templates/allauth/layouts/base.html`).
- **Partners** request API and RSS access in the console; admins approve it in Django admin; the partner then creates a key, of which only a hash is stored (`partners/`).
- If the sign-in pages later need to be React screens, allauth's headless mode allows that with no backend change.

## Where things are managed

| URL | Who | For |
|---|---|---|
| `/` | public users, moderators | the console: dashboard, moderation |
| `/accounts/` | everyone | sign-up, sign-in, passwords |
| `/admin/` | System Administrator | users and roles, sources, keywords, digest and newsletter schedules, report schedules, disease background texts, news and help, partner access, events (edits audited), audit trail (read-only) |
| `/moderation` (console) | Moderators | the queue, event review, duplicates; `/moderation/newsletters` for the newsletter |
| `/crawl/`, `/llm/` | System Administrator (`Admin` role) | existing crawl and LLM monitoring dashboards |

## Versions (Nov 2026)

Engine: Python 3.13 (SRS target 3.14), Django 6.1, DRF 3.18, django-allauth 65, Celery 5.7, redis-py 8, google-genai 3.6. Console: React 19.3, Vite 8.3, TypeScript 6.0, MUI 9.6 (Emotion 11), React Router 8.5, TanStack Query 5, OpenLayers 10.11, ESLint 10.

TypeScript 7 is out, but typescript-eslint and openapi-typescript do not support it yet, so the console stays on 6.0. Python moves to 3.14 once it is on the development machines.
