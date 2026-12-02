# Kubernetes deployment

Manifests for Kubernetes 1.28+ on premises, applied with kustomize. The Docker Compose set-up at the repository root stays the simplest way to run a single server.

| File | What |
|---|---|
| `configmap.yaml` | Settings that are not secret (host name, roles, queue, log format) |
| `secret.example.yaml` | Template for the `rzdo` and `rzdo-gcp` Secrets: copy, fill in, never commit |
| `storage.yaml` | Media volume (ReadWriteMany: report PDFs, news images) and the backup volume |
| `postgres.yaml`, `redis.yaml` | Database (PostgreSQL 18 + PostGIS) and queue, each with its own volume |
| `migrate-job.yaml` | `manage.py migrate`, once per release |
| `engine.yaml` | gunicorn (2 replicas) with readiness `/health/ready/` and liveness `/health/` |
| `workers.yaml` | Celery worker, Celery beat (exactly one) and the LLM worker |
| `console.yaml` | nginx with the React build |
| `ingress.yaml` | HTTPS; Django's paths to the engine, the rest to the console |
| `backup-cronjob.yaml` | Nightly `pg_dump`, 14 days kept |

## First installation

```sh
# 1. Images (from the repository root)
docker build -t registry.example.org/rzdo/engine:1.0.0 engine
docker build -t registry.example.org/rzdo/console:1.0.0 --build-context nginx-conf=nginx console
docker push registry.example.org/rzdo/engine:1.0.0
docker push registry.example.org/rzdo/console:1.0.0

# 2. Edit k8s/kustomization.yaml (registry, tag), configmap.yaml and ingress.yaml (host name)
#    and storage.yaml (storage class). Then the secrets:
kubectl create namespace rzdo
kubectl -n rzdo create secret generic rzdo --from-env-file=rzdo-secrets.env
kubectl -n rzdo create secret generic rzdo-gcp --from-file=gcp-key.json

# 3. Everything else
kubectl apply -k k8s/
kubectl -n rzdo wait --for=condition=complete job/migrate --timeout=300s
kubectl -n rzdo exec deploy/engine -- python manage.py createsuperuser
```

## Releasing a new version

Push the new images with a new tag, set `newTag` in `kustomization.yaml`, then:

```sh
kubectl -n rzdo delete job migrate --ignore-not-found
kubectl apply -k k8s/
```

## Notes

- The ingress controller is the only proxy in front of Django, so `TRUSTED_PROXY_COUNT` is 1.
- Prometheus can scrape `https://<host>/health/metrics` with `Authorization: Bearer <METRICS_TOKEN>`.
- Logs are JSON lines on standard output, with a `service` field per process.
- The console image's nginx also proxies Django's paths (for Docker Compose); in Kubernetes the ingress routes them first, so that part is unused.
