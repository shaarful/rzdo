import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests of the console against a real engine with sample data (manage.py seed_demo).
 *
 *   npm run e2e            (E2E_PYTHON=<path to the engine's python> if "python" is not it)
 *
 * The tests change the data (approve, merge, send...), so they run one at a time, in order,
 * on a database created fresh for each run.
 */
const enginePort = process.env.E2E_ENGINE_PORT ?? '8011'
const consolePort = process.env.E2E_CONSOLE_PORT ?? '5181'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${consolePort}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      command: 'node e2e/start-engine.mjs',
      url: `http://localhost:${enginePort}/health/`,
      timeout: 180_000,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `npx vite --port ${consolePort} --strictPort`,
      url: `http://localhost:${consolePort}/`,
      env: { ENGINE_URL: `http://localhost:${enginePort}` },
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
})
