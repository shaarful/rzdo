import { expect, test } from '@playwright/test'

import { openEvent, signIn } from './helpers.ts'

// The moderator's work (FR-16 to FR-19). Tests run in order and build on each other.
test.describe.configure({ mode: 'serial' })

test.beforeEach(async ({ page }) => {
  await signIn(page, 'moderator@example.org', '/moderation')
})

test('queue tabs, counts and the badge', async ({ page }) => {
  await expect(page.getByRole('link', { name: /Moderation/ }).locator('.badge')).toHaveText('9')
  const tabs = page.getByRole('navigation', { name: 'Queue' })
  await expect(tabs.getByRole('button', { name: /Pending/ })).toContainText('8')
  await expect(tabs.getByRole('button', { name: /Escalated/ })).toContainText('1')
  await expect(tabs.getByRole('button', { name: /Flagged/ })).toContainText('6')
  await expect(page.locator('table.data tbody tr')).toHaveCount(8)

  await tabs.getByRole('button', { name: /Flagged/ }).click()
  await expect(page.locator('table.data tbody tr')).toHaveCount(6)
  await page.getByLabel('Flag').selectOption('unknown_disease')
  await expect(page.locator('table.data tbody tr')).toHaveCount(1)
  await expect(page.locator('table.data')).toContainText('mystery fever')
})

test('edit a field, then approve and go to the next event', async ({ page }) => {
  await openEvent(page, 'Anthrax', 'Rangpur')
  await expect(page.locator('.article')).toContainText('Health officials in Rangpur')

  const cases = page.getByLabel('Confirmed cases')
  await cases.fill('15')
  await expect(page.getByRole('button', { name: 'Approve and next' })).toBeDisabled()
  await expect(page.getByText('Save or undo your changes first.')).toBeVisible()
  await page.getByPlaceholder('Why are you changing it? (optional)').fill('Ministry figure')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('LLM: 12')).toBeVisible()

  const url = page.url()
  await page.getByRole('button', { name: 'Approve and next' }).click()
  await expect(page).not.toHaveURL(url)
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Rangpur')

  const published = await page.request.get('/api/v1/analytics/events/?district=Rangpur')
  const data = await published.json()
  expect(data.count).toBe(1)
  expect(data.results[0].confirmed_case_count).toBe(15)
})

test('reject needs a reason', async ({ page }) => {
  await openEvent(page, 'Rabies', 'Kolkata')
  await page.getByRole('button', { name: 'Reject' }).click()
  const confirm = page.locator('.action-prompt').getByRole('button', { name: 'Reject' })
  await expect(confirm).toBeDisabled()
  await page.getByPlaceholder('Why is it rejected? (required)').fill('Old news from 2025')
  await confirm.click()
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Kolkata')

  await page.goto('/moderation?tab=all&q=Kolkata')
  await expect(page.locator('table.data tbody tr')).toContainText('Rejected')
})

test('escalate with a note; moderators cannot decide escalated events', async ({ page }) => {
  await openEvent(page, 'Nipah', 'Kozhikode')
  await page.getByRole('button', { name: 'Escalate' }).click()
  await page.getByPlaceholder(/What should a senior reviewer look at/).fill('Second Nipah cluster this year')
  await page.locator('.action-prompt').getByRole('button', { name: 'Escalate' }).click()
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Kozhikode')

  await page.goto('/moderation?tab=escalated')
  await expect(page.locator('table.data tbody tr')).toHaveCount(2)
  await openEvent(page, 'Avian influenza', 'Rawalpindi')
  await expect(page.getByText('Escalated events are decided by an administrator.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Approve and next' })).toHaveCount(0)
})

test('an unknown disease must be picked before approval', async ({ page }) => {
  await openEvent(page, 'mystery fever', 'Lahore')
  await expect(page.getByText('Unknown disease', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Approve and next' })).toBeDisabled()
  await expect(page.getByText('The article says “mystery fever”.')).toBeVisible()

  await page.getByLabel('Disease', { exact: true }).selectOption('Anthrax')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.locator('.flag-list')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Approve and next' })).toBeEnabled()
})

test('merge two duplicate events, choosing values from each', async ({ page }) => {
  await page.goto('/moderation?ordering=oldest')
  await openEvent(page, 'Anthrax', 'Gaibandha')
  const heading = await page.getByRole('heading', { level: 1 }).textContent()
  const panel = page.locator('.duplicates')
  await expect(panel).toContainText('same district')
  await panel.getByLabel('Keep this event').check()
  // Take the other event's death count.
  const deaths = panel.locator('tr.differs').filter({ hasText: 'Deaths' })
  await deaths.getByRole('radio').nth(1).check()
  await panel.getByRole('button', { name: 'Merge into this event' }).click()

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading ?? '')
  await expect(page.locator('.source-switch .chip')).toHaveCount(2)
  await expect(panel).toContainText('No open suggestions.')
  await expect(page.locator('.flag-list')).toHaveCount(0)
})

test('keep two similar events apart', async ({ page }) => {
  await openEvent(page, 'Rabies', 'Morang')
  await page.locator('.duplicates').getByRole('button', { name: 'Not a duplicate' }).click()
  await expect(page.locator('.duplicates')).toContainText('No open suggestions.')
  await page.goto('/moderation?tab=flagged')
  await expect(page.locator('table.data')).not.toContainText('Morang')
})

test('the history lists every action and who took it', async ({ page }) => {
  await page.goto('/moderation?tab=all&q=Rangpur')
  await openEvent(page, 'Anthrax', 'Rangpur')
  await page.getByRole('button', { name: 'History' }).click()
  const history = page.locator('ol.history')
  await expect(history).toContainText('Created from LLM output')
  await expect(history).toContainText('Edited by moderator@example.org')
  await expect(history).toContainText('Ministry figure')
  await expect(history).toContainText('Approved by moderator@example.org')
})
