# RZDO-EWS ops

Deployment files for RZDO-EWS. Run every `docker compose` command from this folder.

| File | Purpose |
|---|---|
| `compose.yml` | The dev server stack: `rzdodb` (PostgreSQL 18 + PostGIS), `migrate`, `engine` (Django + gunicorn), `console` (nginx with the React build). Behind profiles: `redis`, `celery-worker`, `celery-beat`, `llm-worker` |
| `.env.example` | Settings for the containers. Copy to `.env` here |
| `secrets/` | Not committed. Holds `gcp-key.json` for Vertex AI, mounted at `/secrets` in the engine containers |
| `nginx/console.conf` | nginx inside the console image: serves the React app and proxies Django's paths |
| `nginx/host-rzdo.conf` | The server's own nginx: HTTPS, forwards to the console container on `WEB_PORT` (8100) |

## How a request travels

```
browser → server nginx :443 (HTTPS) → 127.0.0.1:8100 → rzdo-console (nginx) → engine:8000 (gunicorn)
```

| Path | Served by |
|---|---|
| `/api/`, `/admin/`, `/accounts/`, `/crawl/`, `/llm/`, `/health/`, `/static/` | Django (engine) |
| `/assets/` | React build files, cached for a year (names change on every build) |
| anything else | React's `index.html`, never cached; React Router picks the page |

When adding a Django path that the browser opens directly, add it to `nginx/console.conf` and to `ENGINE_PATHS` in `console/vite.config.ts`.

## Commands

```bash
cp .env.example .env && nano .env           # first time: secret key, DB password, EIOS, email
docker compose up -d --build                # database, engine, console
docker compose exec engine python manage.py createsuperuser
docker compose --profile scheduler up -d    # automatic crawls (Redis + Celery)
docker compose --profile llm up -d          # automatic LLM extraction
docker compose logs -f engine
```

The root `README.md` has the full deployment guide, the Redis-off notes and the one-time steps for moving a server from the old layout.

## Still to come

Kubernetes manifests for the on-prem target. `nginx/console.conf` uses Docker's DNS (`resolver 127.0.0.11`) and the `engine` service name, both of which change under Kubernetes.
