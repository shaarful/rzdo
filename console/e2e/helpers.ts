import { type Page, expect } from '@playwright/test'

export const PASSWORD = 'demo-pass-123'

/** Sign in through the engine's sign-in page (allauth), then land on `next`. */
export async function signIn(page: Page, email: string, next = '/') {
  await page.goto(`/accounts/login/?next=${encodeURIComponent(next)}`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign In' }).click()
  await expect(page).toHaveURL((url) => url.pathname + url.search === next)
}

/** Pick an option in an MUI select (the menu closes by itself). */
export async function choose(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

/** Tick one option in a multiple select (shared/MultiSelect.tsx), then close its menu. */
export async function tick(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  const item = page.getByRole('option', { name: option, exact: true })
  await item.click()
  await expect(item).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')
}

/** Open a queue row by the text of its title (disease link plus place). */
export async function openEvent(page: Page, disease: string, place: string) {
  const row = page.getByRole('row').filter({ hasText: place }).filter({ hasText: disease })
  await row.getByRole('link').first().click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(place)
}
