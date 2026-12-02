# RZDO-EWS development roadmap

The order in which the system is built in-house, by what each part depends on rather than by the SRS milestone numbers (M1–M13). Decided 2 Dec 2026. Update this file as phases finish or the order changes.

**GeoDjango and PostGIS are deferred to phase 10.** Until then, events keep plain latitude/longitude fields and place names (country, division, district, village), and tests and local work keep running on SQLite or plain PostgreSQL.

## Done before the roadmap

| Part | SRS | Notes |
|---|---|---|
| Crawler, EIOS feed, source management | FR-03 to FR-06 | |
| LLM extraction (Gemini on Vertex AI) | FR-07 to FR-10 | |
| Users and roles | FR-01, FR-02 | Sign-up, email sign-in with verification, password reset, Admin/Moderator/User roles enforced with HTTP 403 |
| Repository structure | | `engine/` + `console/`, deployment files at the root, console skeleton |

## Phases

| # | Phase | What | SRS | Status (2 Dec 2026) |
|---|---|---|---|---|
| 0 | **Finish the restructure** | Push the branch and `main`; check sign-up and sign-in locally; move the dev server to the new layout | | Pushed; sign-up and sign-in covered by tests and checked in the browser. Moving the dev server to the new layout still to do on the server |
| 1 | **Foundation** | CI (GitHub Actions: engine tests + console build and lint); require a passing test crawl before a source can be activated | FR-04 | Done |
| 2 | **Events** | `events` app: the Event moderators work on (plain latitude/longitude and place names), created from LLM output through a signal; disease names matched to the disease list; flags; backfill from existing extractions | FR-09, FR-16 | Done |
| 3 | **Moderation backend** | Approve, reject, edit, escalate; duplicate suggestions and merge; audit trail that cannot be changed; moderation API | FR-16 to FR-19 | Done |
| 4 | **Moderation screens** | Console queue, review page, notification badge. First full pipeline: crawl → LLM → moderator → approved event | FR-16 to FR-18 | Done |
| 5 | **Dashboard (without GeoDjango)** | Analytics API and console: epi curve, filters, CSV export, counts by country and district, and a map of the events that have coordinates | FR-11 (partly), FR-12 to FR-14 | Done (also JSON export) |
| 6 | **Daily Digest email** | Digest subscription on the user profile, daily Celery job, real SMTP | FR-20 | Done; real SMTP is a deployment setting (`EMAIL_URL`) |
| 7 | **Situation reports (PDF)** | On demand and scheduled; server-side chart images (and maps once phase 10 is done) | FR-15 | Done, without maps |
| 8 | **Newsletter** | Written by moderators in the console; charts and background added automatically; sent to subscribers | FR-21 | Done |
| 9 | **Content** | News with versions, FAQ, help centre; edited in Django admin, shown in the console | §3.7 | Done |
| 10 | **Geo** | PostgreSQL + PostGIS for local work and tests; GeoDjango; South Asia admin boundaries; place names matched to boundaries; Event latitude/longitude moved into a point field (data migration); choropleth, heat map and marker clustering on the dashboard; maps in reports and newsletters | FR-11 (complete) | To do (the developer is doing this one) |
| 11 | **Users, finishing touches** | Styled sign-in pages, admin MFA, `/admin` limited to the FAO network, approval-based API and RSS access for partners | FR-01, FR-02 | Done |
| 12 | **Hardening** | Speed targets (map ≤ 3 s, epi curve ≤ 2 s), security testing, JSON logging, monitoring, database backups | | Done in code (`docs/security.md`); the external scan is a go-live step |
| 13 | **Deployment and handover** | Kubernetes manifests, installation at the host institute, the five user guides | | Manifests and guides done; installation at the host institute to do |
| 14 | **UAT and go-live** | Testing with the epidemiologist and FAO, fixes, launch | | Plan ready (`docs/uat-plan.md`); testing to do |

Phases 1 to 4 were the critical path: after them, real moderated data exists.

## Where phase 10 plugs in

- `events.Event.latitude` / `longitude` become a point field (one data migration). `moderation/duplicates.py` then uses a PostGIS distance query instead of Python's haversine.
- `analytics/queries.py` gains choropleth counts per boundary; the console map (`features/dashboard/EventMap.tsx`) adds the choropleth, heat map and clustering layers.
- `reports/pdf.py` and `alerts/newsletter.py` add a map image beside the epi curve (`analytics/charts.py`).
- CI already runs on PostgreSQL; switch its service image to `postgis/postgis:18-3.6`.

## What deferring GeoDjango means

- Until phase 10 the map only shows events whose article printed coordinates, which is a minority. Counts by country and district fill the gap on the dashboard.
- The choropleth, heat map and clustering of FR-11 arrive in phase 10.
- Phase 10 includes one data migration: copying each Event's latitude and longitude into the new point field.
