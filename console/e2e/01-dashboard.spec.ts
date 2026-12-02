import { expect, test } from '@playwright/test'

// The public pages, as a visitor who is not signed in. The seed has 13 approved events.

test('dashboard shows only approved events, with figures, curve, map and places', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Zoonotic disease events in South Asia' })).toBeVisible()
  await expect(page.locator('.tile').filter({ hasText: 'Events' }).locator('.tile-value')).toHaveText('13')
  await expect(page.locator('.tile').filter({ hasText: 'Countries' }).locator('.tile-value')).toHaveText('4')

  const legend = page.getByRole('list', { name: 'Diseases' })
  for (const disease of ['Anthrax', 'Avian influenza', 'Nipah', 'Rabies']) await expect(legend).toContainText(disease)
  await expect(page.getByText('7 events with coordinates.')).toBeVisible()
  await expect(page.locator('.event-map canvas').first()).toBeVisible()
  await expect(page.locator('table.breakdown').first()).toContainText('Bangladesh')
  // Pending, rejected and escalated events never appear.
  await expect(page.locator('table.data')).not.toContainText('Rawalpindi')
  await expect(page.locator('table.data')).not.toContainText('Lahore')
})

test('the epi curve has a tooltip and a table view', async ({ page }) => {
  await page.goto('/')
  const bar = page.locator('.chart .bar rect').first()
  await bar.hover()
  await expect(page.locator('.tooltip')).toBeVisible()
  await expect(page.locator('.tooltip')).toContainText('confirmed cases')

  await page.getByRole('button', { name: 'Show as table' }).click()
  await expect(page.locator('.chart table')).toContainText('Total')
  await page.getByRole('button', { name: 'Show chart' }).click()
  await expect(page.locator('.chart svg')).toBeVisible()
})

test('filters change every part of the page and the export', async ({ page }) => {
  await page.goto('/')
  await page.locator('summary', { hasText: 'All diseases' }).click()
  // The box is ticked once the filter is in the address, a moment after the click.
  await page.locator('.multi-menu').getByLabel('Rabies').click()
  await expect(page).toHaveURL(/disease=Rabies/)
  await expect(page.locator('.multi-menu').getByLabel('Rabies')).toBeChecked()
  await expect(page.locator('.tile').filter({ hasText: 'Events' }).locator('.tile-value')).toHaveText('4')
  await expect(page.locator('table.data tbody tr.clickable')).toHaveCount(4)
  await expect(page.getByRole('link', { name: 'Download CSV' })).toHaveAttribute('href', /disease=Rabies/)

  const csv = await page.request.get(
    (await page.getByRole('link', { name: 'Download CSV' }).getAttribute('href')) ?? '',
  )
  expect(csv.headers()['content-type']).toContain('text/csv')
  const lines = (await csv.text()).trim().split('\n')
  expect(lines).toHaveLength(5) // header + 4 events
  expect(lines[0]).toContain('corroborating_sources_count')

  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.locator('.tile').filter({ hasText: 'Events' }).locator('.tile-value')).toHaveText('13')
})

test('an event in the list opens its summary and source', async ({ page }) => {
  await page.goto('/?district=Pune')
  const row = page.locator('tr.clickable').filter({ hasText: 'Pune' })
  await row.click()
  await expect(page.locator('tr.detail-row')).toContainText('Health officials in Pune')
  await expect(row.getByRole('link')).toHaveAttribute('href', /\.example\/news\//)
})

test('news on the landing page opens the article', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: /RZDO-EWS enters user acceptance testing/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('RZDO-EWS enters user acceptance testing')
  await expect(page.locator('.prose strong')).toHaveText('15 December 2026')
})

test('the help widget suggests help for the page, and the help centre searches', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'Help for this page' })
  await panel.getByRole('button', { name: 'What is RZDO-EWS?' }).click()
  await expect(panel).toContainText('Regional Zoonotic Disease Observatory')

  await page.goto('/help')
  await page.getByLabel('Search the help centre').fill('CSV')
  await page.getByRole('link', { name: 'How do I download the data?' }).click()
  await expect(page.locator('.prose')).toContainText('Download CSV')
})

test('visitors are sent to sign in for moderation', async ({ page }) => {
  await page.goto('/moderation')
  await expect(page).toHaveURL(/\/accounts\/login\/\?next=%2Fmoderation/)
})
