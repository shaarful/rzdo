import { expect, test } from '@playwright/test'

import { openEvent, signIn } from './helpers.ts'

// Administrators decide escalated events and reopen decisions.
test.describe.configure({ mode: 'serial' })

test.beforeEach(async ({ page }) => {
  await signIn(page, 'admin@example.org', '/moderation?tab=escalated')
})

test('an administrator approves an escalated event', async ({ page }) => {
  await openEvent(page, 'Avian influenza', 'Rawalpindi')
  await expect(page.getByText('Large numbers', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Approve and next' }).click()
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Rawalpindi')

  await expect
    .poll(async () => (await (await page.request.get('/api/v1/analytics/events/?district=Rawalpindi')).json()).count)
    .toBe(1)
})

test('an administrator reopens an approved event', async ({ page }) => {
  await page.goto('/moderation?tab=all&q=Bogura')
  await openEvent(page, 'Anthrax', 'Bogura')
  await expect(page.locator('.review-head .status')).toHaveText('Approved')
  await page.getByRole('button', { name: 'Reopen' }).click()
  await page.getByPlaceholder('Why reopen it? (required)').fill('Source corrected its figures')
  await page.locator('.action-prompt').getByRole('button', { name: 'Reopen' }).click()
  await expect(page.locator('.review-head .status')).toHaveText('Pending')

  await expect
    .poll(async () => (await (await page.request.get('/api/v1/analytics/events/?district=Bogura')).json()).count)
    .toBe(0)
})

test('the Admin link opens Django admin', async ({ page }) => {
  await page.getByRole('link', { name: 'Admin', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/$/)
  await expect(page.getByRole('link', { name: 'Events' }).first()).toBeVisible()
})
