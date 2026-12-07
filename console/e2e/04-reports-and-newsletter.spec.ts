import { expect, test } from '@playwright/test'

import { signIn } from './helpers.ts'

test.describe.configure({ mode: 'serial' })

test('a moderator generates a situation report that everyone can download', async ({ page, browser }) => {
  await signIn(page, 'moderator@example.org', '/reports')
  await page.locator('input[type=date]').first().fill('2026-11-01')
  await page.locator('input[type=date]').nth(1).fill('2026-11-30')
  await page.getByRole('button', { name: 'Generate PDF' }).click()
  const row = page.locator('table.data tbody tr').first()
  await expect(row).toContainText('Zoonotic diseases in South Asia, 01 Nov to 30 Nov 2026')
  const href = await row.getByRole('link', { name: 'Download PDF' }).getAttribute('href')

  const visitor = await browser.newPage()
  await visitor.goto('/reports')
  await expect(visitor.locator('table.data')).toContainText('01 Nov to 30 Nov 2026')
  await expect(visitor.getByRole('button', { name: 'Generate PDF' })).toHaveCount(0)
  const pdf = await visitor.request.get(href ?? '')
  expect(pdf.headers()['content-type']).toBe('application/pdf')
  expect((await pdf.body()).subarray(0, 4).toString()).toBe('%PDF')
  await visitor.close()
})

test('a moderator writes, previews and sends a newsletter', async ({ page }) => {
  await signIn(page, 'moderator@example.org', '/moderation/newsletters')
  await page.getByRole('button', { name: 'New newsletter' }).click()
  await expect(page).toHaveURL(/\/moderation\/newsletters\/\d+$/)

  await page.getByLabel('From', { exact: true }).fill('2026-11-01')
  await page.getByLabel('To', { exact: true }).fill('2026-11-30')
  await page.getByLabel(/Your analysis/).fill('Anthrax cases **rose** in northern Bangladesh.')
  await expect(page.getByRole('button', { name: 'Send newsletter' })).toBeDisabled()
  await page.getByRole('button', { name: 'Save and refresh preview' }).click()

  await expect(page.getByLabel('Title')).toHaveValue('Zoonotic disease situation, 01 Nov to 30 Nov 2026')
  const preview = page.locator('.panel').filter({ has: page.getByRole('heading', { name: 'Preview' }) })
  await expect(preview.locator('strong', { hasText: 'rose' })).toBeVisible()
  await expect(preview).toContainText('Key figures')
  await expect(preview).toContainText('Bacillus anthracis')
  await expect(preview.locator('img').first()).toBeVisible()

  await page.getByRole('button', { name: 'Send newsletter' }).click()
  await page.getByRole('button', { name: 'Yes, send' }).click()
  await expect(page.getByText(/^Sent .* to \d+ subscribers$/)).toBeVisible()

  await page.goto('/newsletters')
  await page.getByRole('link', { name: /Zoonotic disease situation/ }).click()
  await expect(page.locator('.newsletter')).toContainText('rose')
})
