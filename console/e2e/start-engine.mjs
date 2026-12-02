// Starts the engine for the end-to-end tests: a new SQLite database, migrated and filled with
// manage.py seed_demo, then runserver. Playwright starts this (playwright.config.ts).
//
// Everything that could reach outside is pinned here, whatever engine/.env says: email only
// prints, the LLM queue is off, the cache is in memory, no network limit or MFA.
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const engine = resolve(here, '../../engine')
const data = join(here, '.data')
const python = process.env.E2E_PYTHON ?? 'python'
export const ENGINE_PORT = process.env.E2E_ENGINE_PORT ?? '8011'
const consolePort = process.env.E2E_CONSOLE_PORT ?? '5181'

rmSync(data, { recursive: true, force: true })
mkdirSync(join(data, 'media'), { recursive: true })

const env = {
  ...process.env,
  PIPENV_DONT_LOAD_ENV: '1',
  DJANGO_SETTINGS_MODULE: 'config.settings.dev',
  DATABASE_URL: `sqlite:///${join(data, 'e2e.sqlite3').replaceAll('\\', '/')}`,
  MEDIA_ROOT: join(data, 'media'),
  REDIS_URL: 'locmemcache://',
  EMAIL_URL: 'consolemail://',
  LLM_QUEUE_ENABLED: 'False',
  CRAWLER_BROWSER_ENABLED: 'False',
  ADMIN_REQUIRE_MFA: 'False',
  ADMIN_ALLOWED_NETWORKS: '',
  ANALYTICS_CACHE_SECONDS: '0',
  API_ANON_RATE: '100000/minute',
  CONSOLE_URL: `http://localhost:${consolePort}/`,
  PUBLIC_BASE_URL: `http://localhost:${consolePort}`,
  DJANGO_CSRF_TRUSTED_ORIGINS: `http://localhost:${consolePort}`,
  LOG_LEVEL: 'WARNING',
}

for (const args of [['migrate', '--noinput', '-v', '0'], ['seed_demo']]) {
  const result = spawnSync(python, ['manage.py', ...args], { cwd: engine, env, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const server = spawn(python, ['manage.py', 'runserver', ENGINE_PORT, '--noreload'], {
  cwd: engine,
  env,
  stdio: 'inherit',
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill())
server.on('exit', (code) => process.exit(code ?? 0))
