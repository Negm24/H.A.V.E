import { expect, test, type BrowserContext, type Page } from '@playwright/test'

const origin = 'http://localhost:5174', id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const customer = { id: 'HAV-C876-000000000024', account_type: 'CUSTOMER', first_name: 'Hub', last_name: 'Tester', phone_number: '+201099998876', email: 'hub-tester@example.test', date_of_birth: '24-01-2005', phone_verified_at: '2026-10-10T00:00:00Z' }
const terminal = { serial_number: 'HAVE-TEST-001', display_name: 'HAVE Mark I', address_en: 'Alexandria test address', address_ar: 'عنوان تجريبي بالإسكندرية', status: 'OFFLINE', is_disabled: false, occupancy: 'IN_USE', cart_total_quantity: 2, cart_available: true }
const product = { id: 1, sku: 'DEMO-1', category_id: 1, name_en: 'Demo medicine', name_ar: 'دواء تجريبي', active_ingredient: 'Demo', strength: '500 mg', dosage_form: 'Tablets', pack_description: '24 tablets', price: '10.00', currency: 'EGP', requires_prescription: false, max_quantity_per_order: null, stock_quantity: 12, quantity_limit: 12, image_url: null }

async function fixture(context: BrowserContext, options: { paid?: boolean; expired?: boolean; uncertainResume?: boolean; alreadyPaidOnResume?: boolean; unpaidCue?: boolean; stockIssue?: boolean; checkoutFailure?: 'stock' | 'connection' } = {}) {
  let authenticated = false, cancelled = false, version = 1, quantity = 2, confirmedPaid = options.paid ?? false
  let stockIssue = options.stockIssue ?? false
  const calls: { method: string; path: string; body: Record<string, unknown> | null }[] = []
  const deadline = new Date(Date.now() + (options.expired ? -60_000 : 900_000)).toISOString()
  const cart = () => ({ items: quantity ? [{ product_id: 1, product, quantity, unit_price: '10.00', line_total: (quantity * 10).toFixed(2), issues: stockIssue ? ['stock_changed'] : [] }] : [], total_quantity: quantity, subtotal: (quantity * 10).toFixed(2), total: (quantity * 10).toFixed(2), currency: 'EGP', has_issues: stockIssue && quantity > 0, version: `v${version}`, created_at: null, updated_at: null, expires_at: null, comparison_required: false, adoption_notice: null })
  const order = (paid = confirmedPaid) => ({ id, order_number: 'HAV-ORDER-000001', status: cancelled ? 'CANCELLED' : 'PENDING', channel: 'TERMINAL', collection_required: true, payment_state: paid ? 'PAID' : options.expired || cancelled ? 'EXPIRED' : 'AWAITING_PAYMENT', can_resume: !paid && !cancelled && !options.expired, cart_preserved: paid, customer_id: customer.id, terminal, currency: 'EGP', subtotal: '10.00', customer_payable_amount: '10.00', total_paid: paid ? '10.00' : '0.00', total_refunded: '0.00', email_receipt_to: customer.email, language: 'en', print_requested: false, created_at: new Date(Date.now() - 60_000).toISOString(), expires_at: deadline, paid_at: paid ? new Date().toISOString() : null, collection_deadline: paid ? new Date(Date.now() + 86_400_000).toISOString() : null, completed_at: null, cancellation_reason: cancelled ? 'CUSTOMER_CANCELLED' : '', items: [{ id: 'line-1', product_id: 1, name_en: product.name_en, name_ar: product.name_ar, pack_description: product.pack_description, unit_price: '10.00', quantity_requested: 1, quantity_dispensed: 0, line_total: '10.00', dispense_status: 'PENDING' }], receipt: null, simulated: true, can_collect: false })
  await context.route('**/api/v1/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method(), body = request.postData() ? request.postDataJSON() : null
    calls.push({ path, method, body })
    let status = 200, response: unknown = {}
    const login = () => ({ access_token: 'hub-access', token_type: 'Bearer', expires_in: 900, customer })
    if (path.endsWith('/csrf/')) response = { csrf_token: 'csrf-test' }
    else if (path.endsWith('/hub/refresh/')) { if (authenticated) response = login(); else { status = 401; response = { detail: 'Ended' } } }
    else if (path.endsWith('/hub/login/')) { authenticated = true; response = login() }
    else if (path.endsWith('/hub/logout/')) { authenticated = false; status = 204; response = undefined }
    else if (path.endsWith('/hub/me/')) response = customer
    else if (path === '/api/v1/hub/orders/summary/') response = { awaiting_collection_count: options.paid ? options.unpaidCue ? 1 : 2 : 0, at_terminal_count: 0, elsewhere_count: options.paid ? options.unpaidCue ? 1 : 2 : 0, collection_terminals: options.paid ? [{ serial_number: terminal.serial_number, display_name: terminal.display_name, count: options.unpaidCue ? 1 : 2 }] : [], awaiting_payment_count: options.unpaidCue ? options.paid ? 1 : 2 : 0, attention_count: options.paid || options.unpaidCue ? 2 : 0, ready_order_id: options.paid && options.unpaidCue ? id : null }
    else if (path === '/api/v1/hub/orders/terminals/') response = [terminal, { ...terminal, serial_number: 'HAVE-TEST-002', display_name: 'Unavailable Mark II', is_disabled: true, occupancy: 'UNKNOWN' }, { ...terminal, serial_number: 'HAVE-TEST-003', display_name: 'My session kiosk', occupancy: 'OWN_SESSION' }, { ...terminal, serial_number: 'HAVE-TEST-004', display_name: 'Unknown status kiosk', occupancy: 'UNKNOWN', cart_available: false, cart_total_quantity: null }, { ...terminal, serial_number: 'HAVE-TEST-005', display_name: 'Maintenance kiosk', maintenance_enabled: true, occupancy: 'FREE' }]
    else if (path === '/api/v1/hub/catalogue/categories/') response = { items: [{ id: 1, name_en: 'Pain & fever', name_ar: 'الألم والحمى', product_count: 1, image_url: null }], availability_scope: 'TERMINAL', terminal_serial: terminal.serial_number, observed_at: new Date().toISOString() }
    else if (path === '/api/v1/hub/catalogue/products/') response = { items: [product], availability_scope: 'TERMINAL', terminal_serial: terminal.serial_number, observed_at: new Date().toISOString() }
    else if (path === '/api/v1/hub/cart/version/') response = { version: `v${version}` }
    else if (path.startsWith('/api/v1/hub/cart/')) { if (method === 'PUT') { quantity = Number(body.quantity); version++; stockIssue = false }; response = cart() }
    else if (path === '/api/v1/hub/orders/checkout/' && options.checkoutFailure) {
      await new Promise(resolve => setTimeout(resolve, 900))
      if (options.checkoutFailure === 'connection') { await route.abort('failed'); return }
      stockIssue = true
      status = 409
      response = { detail: 'Stock changed' }
    }
    else if (path === '/api/v1/hub/orders/history/') response = { results: [{ ...order(), pack_count: 1 }], next: null }
    else if (path.endsWith('/resume/')) {
      if (options.uncertainResume) { await route.abort('failed'); return }
      if (options.alreadyPaidOnResume) confirmedPaid = true
      response = { order: order(), checkout_url: options.alreadyPaidOnResume ? null : 'https://payments.kashier.io/session/existing-checkout?mode=test' }
    } else if (path.endsWith('/cancel/')) { cancelled = true; response = order() }
    else if (path === `/api/v1/hub/orders/${id}/`) response = order()
    await route.fulfill({ status, contentType: 'application/json', body: response === undefined ? '' : JSON.stringify(response) })
  })
  await context.route('https://payments.kashier.io/**', route => route.fulfill({ contentType: 'text/html', body: '<h1>Kashier hosted test checkout</h1>' }))
  return { calls, deadline, changeCart: () => { quantity = 4; version++ } }
}

async function login(page: Page) {
  await page.goto(origin); await page.getByLabel('Phone number', { exact: true }).fill('1099998876'); await page.getByLabel('Four-digit PIN', { exact: true }).fill('4826'); await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Hello, Hub' })).toBeVisible()
}

async function openCartCheckout(page: Page) {
  await login(page)
  await page.getByRole('link', { name: /Browse medicines/ }).click()
  await page.getByRole('button', { name: /My session kiosk/ }).click()
  await expect(page.getByRole('button', { name: 'Cart · 2', exact: true })).toBeVisible()
  await page.evaluate(() => history.pushState({}, '', '/checkout'))
  await page.evaluate(() => window.dispatchEvent(new PopStateEvent('popstate')))
  await expect(page.getByRole('heading', { name: 'Checkout', exact: true })).toBeVisible()
}

test('Hub checkout blocks known stock issues and retains email while fixing the cart', async ({ context, page }) => {
  const { calls } = await fixture(context, { stockIssue: true })
  await openCartCheckout(page)
  const email = page.getByLabel('Receipt email address')
  await email.fill('edited@example.test')
  await expect(page.getByRole('alert')).toContainText('Demo medicine — Not enough packs in stock')
  await email.press('Enter')
  await expect(page.getByRole('button', { name: 'Pay securely with Kashier' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Review cart' }).click()
  const cart = page.getByRole('dialog', { name: 'Your cart' })
  await expect(cart).toContainText('Demo medicine')
  await cart.getByRole('button', { name: 'Decrease quantity' }).click()
  await expect(cart).toContainText('10.00 EGP')
  await cart.getByRole('button', { name: 'Close' }).click()
  await expect(email).toHaveValue('edited@example.test')
  await expect(page.getByRole('button', { name: 'Pay securely with Kashier' })).toBeEnabled()
  expect(calls.filter(call => call.path.endsWith('/checkout/'))).toHaveLength(0)
})

for (const scenario of ['stock', 'connection'] as const) test(`Hub checkout recovers from ${scenario} failure without starting another payment`, async ({ context, page }) => {
  const { calls } = await fixture(context, { checkoutFailure: scenario })
  await openCartCheckout(page)
  const pay = page.getByRole('button', { name: 'Pay securely with Kashier' })
  const original = await pay.boundingBox()
  await pay.click()
  await expect(pay).toHaveAttribute('aria-busy', 'true')
  expect(await pay.locator('.have-button-pending-mark svg').count()).toBeGreaterThan(0)
  const pending = await pay.boundingBox()
  expect(pending?.width).toBe(original?.width)
  expect(pending?.height).toBe(original?.height)
  await expect(pay).toHaveCount(0)
  if (scenario === 'stock') {
    await expect(page.locator('.hub-checkout-stock-warning')).toBeFocused()
    await expect(page.getByRole('button', {name: 'Review cart'})).toBeVisible()
    await page.getByLabel('Receipt email address').press('Enter')
  } else {
    await page.getByRole('link', { name: 'Check previous payment' }).click()
    await expect(page.getByRole('link', { name: 'HAV-ORDER-000001' })).toBeVisible()
  }
  expect(calls.filter(call => call.path.endsWith('/checkout/'))).toHaveLength(1)
})

test('multiple ready orders open the filtered history with collection locations', async ({ context, page }) => {
  await page.setViewportSize({ width: 375, height: 850 }); await fixture(context, { paid: true }); await login(page)
  await page.getByRole('link', { name: /Collect order · 2/ }).click()
  await expect(page).toHaveURL(/\/orders\?view=ready$/)
  await expect(page.getByRole('heading', { name: 'Orders ready to collect' })).toBeVisible()
  await expect(page.locator('.hub-order-card')).toContainText(terminal.display_name)
  await page.locator('.hub-order-card').click({ position: { x: 24, y: 8 } })
  await expect(page.getByText('Time left to collect', { exact: true })).toBeVisible()
  await expect(page.getByText('Your saved basket changed after checkout began', { exact: false })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('awaiting payment opens unfinished orders directly from the dashboard', async ({ context, page }) => {
  await page.setViewportSize({ width: 375, height: 850 }); await fixture(context, { unpaidCue: true }); await login(page)
  await expect(page.getByRole('link', { name: /Collect order/ })).toHaveCount(0)
  await page.getByRole('link', { name: 'Awaiting payment · 2' }).click()
  await expect(page).toHaveURL(/\/orders\?view=unpaid$/)
  await expect(page.getByRole('heading', { name: 'Orders awaiting payment' })).toBeVisible()
})

test('ready history loads a second summary page without loading order details', async ({ context, page }) => {
  const { calls } = await fixture(context, { paid: true })
  const pages: string[] = []
  await context.route(url => url.pathname === '/api/v1/hub/orders/history/', async route => {
    const params = new URL(route.request().url()).searchParams
    expect(params.get('view')).toBe('ready')
    const pageNumber = params.get('page') ?? ''
    pages.push(pageNumber)
    await route.fulfill({ json: {
      results: [{ id, order_number: `HAVE-PAGE-${pageNumber}`, terminal, status: 'PENDING', paid_at: new Date().toISOString(),
        collection_required: true, created_at: new Date().toISOString(), pack_count: 1,
        currency: 'EGP', customer_payable_amount: '18.50' }],
      next: pageNumber === '1' ? 2 : null,
    } })
  })
  await login(page)
  await page.getByRole('link', { name: /Collect order · 2/ }).click()
  await expect(page.getByRole('link', { name: 'HAVE-PAGE-1' })).toBeVisible()
  await page.getByRole('button', { name: 'Next page' }).click()
  await expect(page.getByRole('link', { name: 'HAVE-PAGE-2' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled()
  expect(pages).toContain('2')
  expect(calls.some(call => call.path.endsWith(`/orders/${id}/`))).toBe(false)
})

test('order summary failure leaves the dashboard usable and can retry', async ({ context, page }) => {
  await fixture(context, { paid: true })
  let failing = true
  await context.route('**/hub/orders/summary/', route => failing
    ? route.fulfill({ status: 503, json: {} })
    : route.fallback())
  await login(page)
  await expect(page.getByText('Order status is temporarily unavailable.')).toBeVisible()
  await expect(page.getByRole('link', { name: /Browse medicines/ })).toBeVisible()
  failing = false
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(page.getByRole('link', { name: /Collect order · 2/ })).toBeVisible()
})

for (const width of [375, 768, 1440]) for (const arabic of [false, true]) test(`separate ready/payment attention fits ${width}px ${arabic ? 'Arabic' : 'English'}`, async ({ context, page }) => {
  await page.setViewportSize({ width, height: 900 }); await fixture(context, { paid: true, unpaidCue: true }); await login(page)
  if (arabic) await page.getByRole('button', { name: 'العربية', exact: true }).click()
  const card = page.getByRole('link', { name: arabic ? /استلام الطلب/ : /Collect order/ })
  const payment = page.getByRole('link', { name: arabic ? /بانتظار الدفع · 1/ : /Awaiting payment · 1/ })
  await expect(card).toBeVisible()
  await expect(payment).toHaveAttribute('href', '/orders?view=unpaid')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: `test-results/hub-separated-attention-${width}-${arabic ? 'ar' : 'en'}.png` })
  await card.click(); await expect(page).toHaveURL(new RegExp(`/orders/${id}$`))
})

test('zero ready and unpaid orders show no dashboard shortcuts', async ({ context, page }) => {
  await fixture(context); await login(page)
  await expect(page.locator('.hub-dashboard-order-actions')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /My profile/ })).toBeVisible()
})

for (const arabic of [false, true]) test(`rotating Hub keeps both order shortcuts visible ${arabic ? 'Arabic' : 'English'}`, async ({ context, page }) => {
  const { calls } = await fixture(context, { paid: true, unpaidCue: true })
  await page.setViewportSize({ width: 390, height: 844 }); await login(page)
  if (arabic) await page.getByRole('button', { name: 'العربية', exact: true }).click()
  const shortcuts = page.locator('.hub-dashboard-order-action')
  await expect(shortcuts.first()).toBeVisible(); await expect(shortcuts.last()).toBeVisible()
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(shortcuts.first()).toBeVisible(); await expect(shortcuts.last()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 }); await expect(shortcuts.first()).toBeVisible(); await expect(shortcuts.last()).toBeVisible()
  expect(calls.filter(call => ['POST','PUT','DELETE'].includes(call.method) && !call.path.includes('/auth/'))).toHaveLength(0)
})

test('Terminal picker disables unavailable machines and confirms another person’s active session', async ({ context, page }) => {
  const { calls } = await fixture(context); await login(page); await page.getByRole('link', { name: /Browse medicines/ }).click()
  const disabled = page.getByRole('button', { name: /Unavailable Mark II/ })
  await expect(disabled).toBeDisabled(); await expect(disabled).toContainText('This kiosk is unavailable at the moment'); await expect(disabled).toHaveCSS('opacity', '0.5')
  const maintenance = page.getByRole('button', { name: /Maintenance kiosk/ })
  await expect(maintenance).toBeDisabled(); await expect(maintenance).toContainText('Maintenance · shopping and collection paused')
  const occupied = page.getByRole('button', { name: /HAVE Mark I/ })
  await expect(occupied).toContainText('Saved cart · 2 items'); await occupied.click()
  const modal = page.getByRole('dialog', { name: 'This kiosk is physically used by another user.' })
  await expect(modal).toContainText('availability can change before checkout')
  expect(calls.filter(call => call.path.includes('/catalogue/'))).toHaveLength(0)
  await modal.getByRole('button', { name: 'Continue browsing' }).click(); await expect(page.getByRole('link', { name: /Pain & fever/ })).toBeVisible()
  await page.goto(origin + '/browse'); await page.getByRole('button', { name: /My session kiosk/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.getByRole('link', { name: /Pain & fever/ })).toBeVisible()
  await page.goto(origin + '/browse'); await expect(page.getByRole('button', { name: /Unknown status kiosk/ })).toContainText('Usage status unavailable')
  await page.getByRole('button', { name: 'العربية', exact: true }).click(); await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('button', { name: /Maintenance kiosk/ })).toBeDisabled()
  await expect(page.getByText('صيانة · التسوق والاستلام متوقفان مؤقتًا', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('the saved machine basket updates from lightweight polling without writing or replacing it', async ({ context, page }) => {
  const mock = await fixture(context); await login(page); await page.getByRole('link', { name: /Browse medicines/ }).click(); await page.getByRole('button', { name: /My session kiosk/ }).click()
  await expect(page.getByRole('button', { name: 'Cart · 2', exact: true })).toBeVisible(); mock.changeCart()
  await expect(page.getByRole('button', { name: 'Cart · 4', exact: true })).toBeVisible({ timeout: 6_000 })
  expect(mock.calls.filter(call => call.path.endsWith('/cart/version/')).length).toBeGreaterThan(0)
  expect(mock.calls.filter(call => ['PUT', 'DELETE'].includes(call.method))).toHaveLength(0)
})

test('unfinished Terminal checkout resumes from Hub with exactly one resume and no new checkout', async ({ context, page }) => {
  const { calls } = await fixture(context); await login(page); await page.goto(origin + '/orders')
  await expect(page.getByRole('heading', { name: 'Unfinished checkouts' })).toBeVisible(); await expect(page.getByText('Awaiting payment', { exact: true })).toBeVisible(); await expect(page.getByText('Payment time left', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Continue payment', exact: true }).click()
  await expect(page).toHaveURL('https://payments.kashier.io/session/existing-checkout?mode=test')
  expect(calls.filter(call => call.path.endsWith('/resume/'))).toHaveLength(1); expect(calls.filter(call => call.path.endsWith('/checkout/'))).toHaveLength(0)
})

test('expired attempts cannot resume and cancelling checkout needs explicit confirmation', async ({ context, page }) => {
  const { calls } = await fixture(context, { expired: true }); await login(page); await page.goto(origin + '/orders')
  await expect(page.getByRole('button', { name: 'Continue payment' })).toHaveCount(0); await expect(page.getByText('The payment window has ended.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel checkout' }).click(); const modal = page.getByRole('dialog', { name: 'Cancel checkout' })
  expect(calls.filter(call => call.path.endsWith('/cancel/'))).toHaveLength(0)
  await modal.getByRole('button', { name: 'Confirm', exact: true }).click(); await expect(page.getByText('Cancelled', { exact: true })).toBeVisible()
  expect(calls.filter(call => call.path.endsWith('/cancel/'))).toHaveLength(1)
})

test('an uncertain resume is never automatically repeated', async ({ context, page }) => {
  const { calls } = await fixture(context, { uncertainResume: true }); await login(page); await page.goto(origin + '/orders')
  await page.getByRole('button', { name: 'Continue payment' }).click(); await expect(page.getByRole('alert')).toContainText('Payment could not be resumed')
  expect(calls.filter(call => call.path.endsWith('/resume/'))).toHaveLength(1)
})

test('an already-paid resume response shows the collection result without sending the browser to Kashier', async ({ context, page }) => {
  const { calls } = await fixture(context, { alreadyPaidOnResume: true }); await login(page); await page.goto(`${origin}/orders/${id}`)
  await page.getByRole('button', { name: 'Continue payment' }).click()
  await expect(page).toHaveURL(`${origin}/orders/${id}`); await expect(page.getByRole('heading', { name: 'Paid · awaiting collection' })).toBeVisible()
  expect(calls.filter(call => call.path.endsWith('/resume/'))).toHaveLength(1); expect(calls.filter(call => call.path.endsWith('/checkout/'))).toHaveLength(0)
})
