# RZDO-EWS console

The React app of RZDO-EWS: the public dashboard (map, epi curves, filters, exports) and the moderator screens. Everything it shows comes from the engine's REST API under `/api/v1/`; it has no database and never handles passwords.

Stack: React 19, Vite 8, TypeScript 6, MUI 9 (Material UI, with Emotion), React Router 8, TanStack Query 5, OpenLayers 10. Needs Node.js 22.12 or later.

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
├── main.tsx                 entry point: MUI theme, CssBaseline, the Public Sans font
├── theme.ts                 the MUI theme and the named colours (COLORS) used across screens
├── app/
│   ├── App.tsx              routes (every page but the dashboard loaded on first visit) and the TanStack Query client
│   ├── Layout.tsx           top bar: navigation, moderation badge, account menu; phone drawer
│   └── RequireRole.tsx      guards pages by role (the API checks again)
├── api/
│   ├── client.ts            fetch wrapper: /api/v1 prefix, session cookie, CSRF header
│   ├── schema.yaml          OpenAPI schema written by the engine
│   └── schema.d.ts          TypeScript types generated from it
├── features/                one folder per part of the SRS
│   ├── auth/useMe.ts        who is signed in (GET /api/v1/me/), role checks, sign-in URLs
│   ├── dashboard/           FR-11 to FR-14: map (EventMap.tsx), later epi curve, filters, CSV
│   └── moderation/          FR-16 to FR-19: queue, clusters, event actions
└── shared/                  used across features: ui.tsx (Page, PageHeader, Panel, Empty, DateField, Prose…),
                             MultiSelect.tsx, format.ts, palette.ts (chart colours)
```

New screens go in a new folder under `features/` with their own route in `app/App.tsx`.

## Look and feel

Built with MUI components and the theme in `src/theme.ts`: by default emerald green for the frame and actions, amber for what needs attention, red for deaths and rejections, panels with hairline borders on a pale green-white page (`Panel` in `shared/ui.tsx`). The coloured band at the top of the dashboard, with the headline figures, is the one strong element; keep the other screens quiet.

The colour themes are in `src/palettes.ts` (emerald and amber by default, `DEFAULT_PALETTE`; blues: indigo and saffron, ocean and aqua, azure and amber, East Bay, periwinkle and green; violets: violet and mint, plum and gold; greens: emerald and amber, pine and lime, forest and ochre, teal and turmeric; yellows: sunflower, charcoal and signal yellow), and the palette button in the header switches between them (`app/themeChoice.ts`, remembered in `localStorage` as `rzdo-theme`). Each theme has a light and a dark scheme. Readers switch with the sun/moon button; until they do, the console follows the computer's setting, and MUI remembers the choice. Every colour is a role in `palettes.ts` with a value per theme and scheme, and `COLORS.<role>` is that role's CSS variable, so:

- Style with the `sx` prop and `COLORS` (or MUI palette paths such as `text.secondary`), never a hex value, or the screen will break in one of the schemes. Add a role to every theme and scheme in `palettes.ts` when nothing fits. Use `accent` for fills and `accentEdge` for lines on the page (some accents are too pale to see as a line). On the header and the dashboard band use the `band*` roles (`bandText`, `bandStrong`, `bandLine`, `bandHover`, `bandMark`), never white: most bands are dark, but periwinkle's is light with navy text.
- In SVG, put colours in `style` (`style={{ fill: COLORS.primary }}`), not in `fill` or `stroke` attributes.
- The map draws on a canvas, which cannot read CSS variables; its markers take the chosen theme's light-scheme `primary` as a value (`EventMap.tsx`).
- Newsletter HTML keeps its own colours, so it is always shown on a white sheet (`emailSheet`).
- `public/color-scheme.js` applies the saved scheme before the app loads, so dark-mode readers do not see a white flash. It is a file, not inline, because the CSP allows only scripts from the site.

The disease colours in charts (`series1` to `series8` in `palettes.ts`, the same in every theme, used through `shared/palette.ts`) were checked for colour-blind readers against the panel surface of each scheme; keep their order.

The Django sign-in pages (`engine/config/templates/allauth/layouts/base.html`) copy the same colours by hand; change both together.

Some elements keep a plain class name (`tile`, `data`, `clickable`, `article`, `duplicates`, `action-prompt`, `history`…) only so the end-to-end tests can find them. Keep those class names when you restyle a screen.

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
