import { expect, test } from '@playwright/test'

// Fresh Vite containers can spend part of the first visit compiling dependencies.
test.setTimeout(60_000)

const kiosk = 'http://localhost:5173'
const selector = 'a'.repeat(32)
const availability = { available: true, maintenance: false, is_disabled: false }

test('Terminal missing path keeps the assigned kiosk and returns to attract', async ({ page }) => {
  await page.route('**/api/v1/terminals/**', route => route.fulfill({ json: availability }))
  await page.setViewportSize({ width: 1024, height: 600 })
  await page.goto(`${kiosk}/missing-page?terminal=${selector}`)
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeFocused()
  await page.reload()
  await page.getByRole('button', { name: /Return to Terminal/ }).click()
  await expect(page).toHaveURL(`${kiosk}/?terminal=${selector}`)
  await expect(page.getByRole('button', { name: /Touch to start/ })).toBeVisible()
})

test('Terminal shows link, setup and connection failures separately and retries on the assigned link', async ({ page }) => {
  await page.route('**/api/v1/terminals/heartbeat/', route => route.fulfill({ json: availability }))
  let failure: 'link' | 'setup' | 'connection' | null = 'link'
  await page.route('**/api/v1/terminals/availability/', route => {
    if (failure === 'link') return route.fulfill({ status: 404, json: { code: 'terminal_link_unknown' } })
    if (failure === 'setup') return route.fulfill({ status: 503, json: { code: 'terminal_setup_required' } })
    if (failure === 'connection') return route.abort()
    return route.fulfill({ json: availability })
  })
  await page.goto(`${kiosk}/language?terminal=${selector}`)
  await expect(page.getByRole('heading', { name: 'This kiosk link isn’t recognized' })).toBeVisible()
  failure = 'setup'
  await page.getByRole('button', { name: /Check link again/ }).click()
  await expect(page.getByRole('heading', { name: 'This kiosk needs attention' })).toBeVisible()
  failure = 'connection'
  await page.getByRole('button', { name: /Check again/ }).click()
  await expect(page.getByRole('heading', { name: 'We couldn’t connect' })).toBeVisible()
  failure = null
  await page.getByRole('button', { name: /Try again/ }).click()
  await expect(page.getByRole('heading', { name: /Your health, within reach/ })).toBeVisible()
  await expect(page).toHaveURL(`${kiosk}/?terminal=${selector}`)
})

test('Advisor unknown path respects saved Arabic and dark theme with a static crack in reduced motion', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('have:advisor:language', 'ar')
    localStorage.setItem('have:advisor:appearance', 'dark')
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('http://localhost:5175/advisor/missing-page')
  await expect(page.getByRole('heading', { name: 'الصفحة غير موجودة' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.locator('.have-error-card')).toHaveCSS('background-color', 'rgb(33, 30, 43)')
  await expect(page.locator('.have-error-mark-dark .er-intact')).toHaveCSS('display', 'none')
  await expect(page.locator('.have-error-mark-dark .er-a')).not.toHaveCSS('transform', 'none')
  await page.getByRole('button', { name: 'فتح المستشار' }).click()
  await expect(page).toHaveURL('http://localhost:5175/advisor/')
})

test('Hub and Admin missing routes return to their own entry flows', async ({ page }) => {
  await page.route('**/api/v1/**', route => route.fulfill({ status: 401, json: {} }))
  for (const [origin, action] of [['http://localhost:5174', 'Go to Hub'], ['http://localhost:5176', 'Go to overview']]) {
    await page.goto(`${origin}/missing-page`)
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
    await page.getByRole('button', { name: action }).click()
    await expect(page).toHaveURL(`${origin}/login`)
  }
})
