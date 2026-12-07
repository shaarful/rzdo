import { expect, test } from '@playwright/test'

import { signIn, tick } from './helpers.ts'

test('a user subscribes to the Daily Digest for chosen diseases', async ({ page }) => {
  await signIn(page, 'user@example.org', '/account')
  await expect(page.getByRole('heading', { name: 'Your account' })).toBeVisible()
  await page.getByLabel(/Daily Digest/).check()
  await tick(page, 'Diseases', 'Anthrax')
  await page.getByRole('button', { name: 'Save preferences' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()

  await page.reload()
  await expect(page.getByLabel(/Daily Digest/)).toBeChecked()
  await expect(page.getByRole('combobox', { name: 'Diseases' })).toHaveText('Anthrax')
})

test('a user asks for partner data access', async ({ page }) => {
  await signIn(page, 'user@example.org', '/account')
  const partner = page.locator('.panel').filter({ hasText: 'Partner data access' })
  await partner.getByLabel('Organisation').fill('WHO SEARO')
  await partner.getByLabel('Purpose').fill('Regional situation dashboards')
  await partner.getByRole('button', { name: 'Request access' }).click()
  await expect(partner).toContainText('Waiting for an administrator to approve it.')
})

test('users cannot open moderation', async ({ page }) => {
  await signIn(page, 'user@example.org', '/account')
  await expect(page.getByRole('link', { name: /Moderation/ })).toHaveCount(0)
  await page.goto('/moderation')
  await expect(page.getByText('You do not have access to this page.')).toBeVisible()
  expect((await page.request.get('/api/v1/moderation/events/')).status()).toBe(403)
})

test('an unsubscribe link that is not valid says so', async ({ page }) => {
  await page.goto('/unsubscribe?token=wrong&list=digest')
  await page.getByRole('button', { name: 'Unsubscribe' }).click()
  await expect(page.getByText('This unsubscribe link is not valid.')).toBeVisible()
})
