# RZDO-EWS console

The React app of RZDO-EWS: the public dashboard (map, epi curves, filters, exports) and the moderator screens. Everything it shows comes from the engine's REST API under `/api/v1/`; it has no database and never handles passwords.

Stack: React 19, Vite 8, TypeScript 6, React Router 8, TanStack Query 5, OpenLayers 10. Needs Node.js 22.12 or later.

## Running it

```powershell
npm install
npm run dev          # http://localhost:5173
```

The engine must be running on port 8000 (`cd ../engine; pipenv run python manage.py runserver`). Vite passes `/api`, `/admin`, `/accounts`, `/crawl`, `/llm`, `/health` and `/static` to it (`vite.config.ts`), so open only `http://localhost:5173/`: the session cookie and CSRF then work as they do in production. To point at another engine: `$env:ENGINE_URL="http://host:8000"; npm run dev`.

| Script | Does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check, then build into `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript only |
| `npm run gen:api` | Regenerate `src/api/schema.d.ts` from `src/api/schema.yaml` |

## Layout

```
src/
├── main.tsx                 entry point, global CSS
├── app/
│   ├── App.tsx              routes and the TanStack Query client
│   ├── Layout.tsx           top bar: navigation, sign in / sign out
│   └── RequireRole.tsx      guards pages by role (the API checks again)
├── api/
│   ├── client.ts            fetch wrapper: /api/v1 prefix, session cookie, CSRF header
│   ├── schema.yaml          OpenAPI schema written by the engine
│   └── schema.d.ts          TypeScript types generated from it
├── features/                one folder per part of the SRS
│   ├── auth/useMe.ts        who is signed in (GET /api/v1/me/), role checks, sign-in URLs
│   ├── dashboard/           FR-11 to FR-14: map (EventMap.tsx), later epi curve, filters, CSV
│   └── moderation/          FR-16 to FR-19: queue, clusters, event actions
└── shared/                  components and styles used across features
```

New screens go in a new folder under `features/` with their own route in `app/App.tsx`.

## Sign-in

Sign-in, sign-up and password reset are Django pages (django-allauth). The console links to `/accounts/login/?next=<current page>` and Django sends the user back afterwards. `useMe()` returns `{authenticated, email, name, role}`. `hasRole(me, 'Moderator')` is true for moderators and admins.

## API types

When an engine API changes, regenerate the types so TypeScript catches mismatches:

```powershell
cd ../engine; pipenv run python manage.py spectacular --file ../console/src/api/schema.yaml
cd ../console; npm run gen:api
```

Use them as `components['schemas']['Me']` (see `features/auth/useMe.ts`). Commit both `schema.yaml` and `schema.d.ts`.

## Production

`Dockerfile` builds the app with Node, then copies `dist/` into an nginx image together with `../nginx/console.conf`. That nginx serves the React files, sends unknown paths to `index.html` so React Router can handle them, and proxies Django's paths to the engine. Build it through compose from the repository root, or by hand:

```bash
docker build --build-context nginx-conf=../nginx -t rzdo-console .
```

## End-to-end tests

`npm run e2e` runs the Playwright tests in `e2e/` in Chromium. They start the engine on a new SQLite database filled by `manage.py seed_demo` (port 8011) and Vite (port 5181), then sign in as the demo moderator, administrator and user and go through the moderation, newsletter, report, account and dashboard flows. The engine's settings are pinned in `e2e/start-engine.mjs` (email only prints, no Redis), so `engine/.env` cannot send them anywhere.

```sh
npx playwright install chromium          # once
E2E_PYTHON="$(cd ../engine && pipenv --py)" npm run e2e
```

CI runs them in the `e2e` job; on failure the HTML report is uploaded as an artifact.
