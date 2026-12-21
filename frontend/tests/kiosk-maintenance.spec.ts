import { expect, test } from '@playwright/test'

test('reconnect during a device check queues one follow-up without starting a session', async ({ page }) => {
  let availability = 0, heartbeats = 0, customerRequests = 0, holding = false
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.clock.install()
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/availability/')) {
      availability++
      if (holding) await held
    }
    if (path.endsWith('/heartbeat/')) heartbeats++
    if (path.includes('/sessions/')) customerRequests++
    await route.fulfill({ json: { maintenance: true, available: false, is_disabled: false } })
  })
  await page.goto('http://localhost:5173')
  await expect(page.getByRole('heading', { name: 'This kiosk is under maintenance' })).toBeVisible()
  const initialCalls = availability
  holding = true
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  try {
    await expect.poll(() => availability).toBe(initialCalls + 1)
    await expect.poll(() => heartbeats).toBeGreaterThanOrEqual(availability)
    await page.evaluate(() => {
      for (let event = 0; event < 3; event++) window.dispatchEvent(new Event('online'))
    })
    expect(availability).toBe(initialCalls + 1)
  } finally { holding = false; release() }
  await expect.poll(() => availability).toBe(initialCalls + 2)
  await page.clock.runFor(1000)
  expect(availability).toBe(initialCalls + 2)
  expect(customerRequests).toBe(0)
})

test('device reporting continues while hidden and retries on reconnect without customer activity', async ({ page }) => {
  let heartbeats = 0, availabilityFails = false, customerRequests = 0
  await page.clock.install()
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/heartbeat/')) heartbeats++
    if (path.includes('/sessions/')) customerRequests++
    if (path.endsWith('/availability/') && availabilityFails) return route.abort()
    await route.fulfill({ json: { maintenance: false, available: true, is_disabled: false } })
  })
  await page.goto('http://localhost:5173')
  await expect.poll(() => heartbeats).toBeGreaterThan(0)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  availabilityFails = true
  const before = heartbeats
  await page.clock.runFor(31_000)
  await expect.poll(() => heartbeats).toBeGreaterThan(before)
  const beforeReconnect = heartbeats
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect.poll(() => heartbeats).toBeGreaterThan(beforeReconnect)
  expect(customerRequests).toBe(0)
})

test('confirmed maintenance blocks all entry, stays closed on network failure and explicitly restores', async ({ page }) => {
  let maintenance = true, unavailable = false, sessions = 0
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/sessions/')) sessions++
    if (unavailable && path.endsWith('/availability/')) return route.abort()
    const body = path.endsWith('/availability/') || path.endsWith('/heartbeat/')
      ? { maintenance, is_disabled: false, available: !maintenance, last_seen_at: null, unavailable_reason: maintenance ? 'Maintenance' : null }
      : {}
    await route.fulfill({ json: body })
  })
  await page.setViewportSize({ width: 1024, height: 600 })
  await page.goto('http://localhost:5173')
  await expect(page.getByRole('heading', { name: 'This kiosk is under maintenance' })).toBeVisible()
  await expect(page.getByText('هذا الكشك قيد الصيانة', { exact: true })).toBeVisible()
  await expect(page.locator('.have-error-mark:not(.have-error-mark-dark) .sd-mood')).toBeVisible()
  await expect(page.getByRole('button', { name: /Touch to start/ })).toHaveCount(0)
  expect(sessions).toBe(0)
  expect(await page.locator('main').evaluate(element => element.scrollHeight <= element.clientHeight)).toBe(true)
  unavailable = true
  await page.getByRole('button', { name: /Check availability/ }).click()
  await expect(page.getByRole('heading', { name: 'This kiosk is under maintenance' })).toBeVisible()
  unavailable = false; maintenance = false
  await page.getByRole('button', { name: /Check availability/ }).click()
  await expect(page.getByRole('button', { name: /Touch to start/ })).toBeVisible()
  expect(sessions).toBe(0)
})
