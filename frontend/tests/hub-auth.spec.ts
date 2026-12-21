import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { generateFixtureQr } from './qr-fixture'

const origin = 'http://localhost:5174'
const customer = { id: 'HAV-C876-000000000024', account_type: 'CUSTOMER', first_name: 'Hub', last_name: 'Tester', phone_number: '+201099998876', email: 'hub-tester@example.test', date_of_birth: '24-01-2005', phone_verified_at: '2026-10-10T00:00:00Z', email_verified_at: null }
const challengeId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const payload = `${challengeId}.test-secret`
type Call = { path: string; method: string; body: Record<string, unknown> | null; bearer: string | undefined }

async function mockHub(context: BrowserContext, options: { shortCode?: boolean; limited?: boolean; offlineLogout?: boolean; shortAccess?: boolean; qrStatus?: string; qrScanFails?: boolean; qrApprovalFails?: boolean; qrApprovalResponseLost?: boolean } = {}) {
  const calls: Call[] = []; let signedIn = false, signupStage = 0, sequence = 0, confirming = false
  await context.route('**/api/v1/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname, body = request.postData() ? request.postDataJSON() : null
    calls.push({ path, method: request.method(), body, bearer: request.headers().authorization })
    let status = 200, response: unknown = {}
    const result = () => ({ access_token: `access-${++sequence}`, token_type: 'Bearer', expires_in: options.shortAccess ? 1 : 900, customer })
    if (path.endsWith('/csrf/')) response = { csrf_token: 'csrf-test' }
    else if (path.endsWith('/hub/refresh/')) { if (!signedIn) { status = 401; response = { detail: 'Ended' } } else response = result() }
    else if (path.endsWith('/hub/login/')) {
      if (options.limited) { status = 429; response = { detail: 'Wait' } }
      else if (body?.pin !== '4826') { status = 401; response = { detail: 'Incorrect credentials' } }
      else { signedIn = true; response = result() }
    } else if (path.endsWith('/hub/logout/')) {
      if (options.offlineLogout) { await route.abort('failed'); return }
      signedIn = false; status = 204; response = undefined
    } else if (path.endsWith('/hub/me/')) response = customer
    else if (path.endsWith('/signup/')) { signupStage = 0; status = 202; response = { challenge_id: challengeId, expires_in: options.shortCode ? 1 : 300, resend_after: 1, detail: 'Sent' } }
    else if (path.endsWith('/signup/verify/')) {
      if (body?.code !== '123456') { status = 400; response = { detail: 'Invalid code' } }
      else if (++signupStage === 1) { status = 202; response = { challenge_id: challengeId, expires_in: 300, next_step: 'email', detail: 'Email sent' } }
      else { status = 201; response = customer }
    } else if (path.endsWith('/pin-reset/request/')) { status = 202; response = { challenge_id: challengeId, expires_in: 300, resend_after: 1, detail: 'If found' } }
    else if (path.endsWith('/pin-reset/verify/')) response = { reset_token: 'proof-test', expires_in: 300 }
    else if (path.endsWith('/pin-reset/complete/')) {
      if (body?.new_pin === '1111') { status = 400; response = { new_pin: ['Choose a less predictable PIN.'] } }
      else response = { detail: 'Reset complete' }
    } else if (path.includes('/qr-login/')) {
      if (path.endsWith('/scan/') && options.qrScanFails) {
        await route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ detail: 'QR expired' }) }); return
      }
      if (path.endsWith('/confirm/') && options.qrApprovalFails) { await route.abort('failed'); return }
      if (path.endsWith('/confirm/')) confirming = body?.approve === true
      if (path.endsWith('/confirm/') && options.qrApprovalResponseLost) { await route.abort('failed'); return }
      response = { challenge_id: challengeId, status: path.endsWith('/confirm/') && !body?.approve ? 'rejected' : confirming ? options.qrStatus || 'completed' : 'waiting_for_confirmation', expires_in: 90, terminal: { serial_number: 'HAVE-TEST-001', display_name: 'Test Terminal', address_en: 'Cairo test address', address_ar: 'عنوان اختبار القاهرة' } }
      if (path.endsWith('/confirm/') && body?.approve) (response as { status: string }).status = 'approved'
    }
    await route.fulfill({ status, contentType: 'application/json', headers: status === 429 ? { 'Retry-After': '2' } : {}, body: response === undefined ? '' : JSON.stringify(response) })
  })
  return calls
}

async function login(page: Page, pin = '4826', remember = false) {
  await page.goto(origin); await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible()
  await page.getByLabel('Phone number', { exact: true }).fill('1099998876')
  await page.getByLabel('Four-digit PIN', { exact: true }).fill(pin)
  if (remember) await page.getByLabel('Remember me').check()
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
async function registration(page: Page) {
  await page.goto(`${origin}/signup`)
  await page.getByLabel('First name', { exact: true }).fill('Ahmed')
  await page.getByLabel('Last name', { exact: true }).fill('Sherif')
  await page.getByLabel('Phone number', { exact: true }).fill('1099998876')
  await page.getByLabel('Email address', { exact: true }).fill('hub-test@example.test')
  await page.getByLabel('Date of birth', { exact: true }).pressSequentially('24012005')
  await expect(page.getByLabel('Date of birth', { exact: true })).toHaveValue('24/01/2005')
  await page.getByLabel('Four-digit PIN', { exact: true }).fill('4826')
  await page.getByLabel('Confirm PIN', { exact: true }).fill('4826')
  await page.getByRole('button', { name: 'Send verification code', exact: true }).click()
}
async function verify(page: Page, code = '123456') {
  await page.getByLabel('Verification code', { exact: true }).fill(code)
  await page.getByRole('button', { name: 'Verify code', exact: true }).click()
}
async function fakeCamera(page: Page, qrPayload = payload) {
  // Render a real QR from the existing test tooling dependency, then feed local
  // video frames through ZXing. This does not bypass the scanner or API flow.
  const require = createRequire(new URL('../kiosk/package.json', import.meta.url))
  const { QRCodeSVG } = require('qrcode.react'), React = require('react'), { renderToStaticMarkup } = require('react-dom/server')
  const svg = renderToStaticMarkup(React.createElement(QRCodeSVG, { value: qrPayload, size: 500, marginSize: 4, xmlns: 'http://www.w3.org/2000/svg' }))
  await page.evaluate(async svg => {
    const image = new Image(); image.src = 'data:image/svg+xml;base64,' + btoa(svg); await image.decode()
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 500; canvas.getContext('2d')!.drawImage(image, 0, 0)
    ;(window as unknown as { stoppedTracks: number }).stoppedTracks = 0
    navigator.mediaDevices.getUserMedia = async () => {
      const stream = canvas.captureStream(30)
      const frames = setInterval(() => canvas.getContext('2d')!.drawImage(image, 0, 0), 35)
      stream.getTracks().forEach(track => { const stop = track.stop.bind(track); track.stop = () => { clearInterval(frames); (window as unknown as { stoppedTracks: number }).stoppedTracks++; stop() } })
      return stream
    }
  }, svg)
}

test('login, remember me, real-shaped profile, reload restoration and logout', async ({ context, page }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const calls = await mockHub(context); await login(page, '4826', true)
  await expect(page.getByRole('heading', { name: 'Hello, Hub' })).toBeVisible()
  expect(calls.find(call => call.path.endsWith('/hub/login/'))?.body).toEqual({ phone_number: '1099998876', pin: '4826', remember_me: true })
  await page.getByRole('link', { name: /My profile/ }).click()
  const copy = page.getByRole('button', { name: 'Copy account ID' })
  await expect(copy.getByText('Account ID', { exact: true })).toBeVisible()
  await expect(copy.getByText(customer.id, { exact: true })).toBeVisible()
  await expect(copy.locator('svg')).toHaveCount(1)
  await expect(page.locator('.hub-profile-hero')).not.toContainText('Verified account')
  await copy.focus()
  await copy.press('Enter')
  await expect(page.getByText('Account ID copied.', { exact: true })).toHaveCount(1)
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(customer.id)
  await expect(page.getByText(customer.email, { exact: true })).toBeVisible()
  const labels = page.locator('.hub-profile-fields dt')
  await expect(labels.filter({ hasText: 'Phone number' }).getByRole('img', { name: 'Verified', exact: true })).toBeVisible()
  const emailLabel = labels.filter({ hasText: 'Email address' })
  await expect(emailLabel.getByRole('img', { name: 'Not verified', exact: true })).toBeVisible()
  await expect(page.getByText('January 24, 2005', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Payment methods' })).toHaveAttribute('href', '/payment-methods')
  const security = page.getByRole('button', { name: /^Security/ })
  const settings = page.getByRole('button', { name: /^Settings/ })
  const privacy = page.getByRole('button', { name: /^Privacy & data/ })
  for (const trigger of [security, settings, privacy]) {
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  }
  await security.click()
  await settings.click()
  await expect(page.getByRole('button', { name: 'Change', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'View', exact: true })).toBeDisabled()
  await expect(page.getByRole('group', { name: 'Appearance' }).getByRole('button')).toHaveCount(3)
  await expect(page.getByRole('combobox', { name: 'Preferred kiosk' })).toBeDisabled()
  await expect(page.getByRole('switch', { name: 'Collection reminders' })).toBeDisabled()
  await expect(page.getByRole('link', { name: /sign in to kiosk/i })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
  await privacy.click()
  await expect(privacy).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.hub-profile-accordion').filter({ has: privacy }).locator('.hub-profile-options')).toHaveCount(0)
  await expect(page.locator('input')).toHaveCount(0)
  await expect.poll(() => calls.find(call => call.path.endsWith('/hub/me/'))?.bearer).toMatch(/^Bearer access-/)
  const profileReads = calls.filter(call => call.path.endsWith('/hub/me/')).length
  await page.getByRole('button', { name: 'Refresh profile' }).click()
  await expect.poll(() => calls.filter(call => call.path.endsWith('/hub/me/')).length).toBeGreaterThan(profileReads)
  await page.route('**/hub/me/', route => route.fulfill({ json: { ...customer, email_verified_at: customer.phone_verified_at } }))
  await page.getByRole('button', { name: 'Refresh profile' }).click()
  await expect(emailLabel.getByRole('img', { name: 'Verified', exact: true })).toBeVisible()
  await page.reload(); await expect(page.getByText(customer.email, { exact: true })).toBeVisible()
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([])
  await page.getByRole('button', { name: 'Sign out', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible()
  await expect(page.getByText(customer.email)).toHaveCount(0)
})

test('profile accordion height moves later sections during expansion and collapse', async ({ context, page }) => {
  await mockHub(context); await login(page)
  await page.getByRole('link', { name: /My profile/ }).click()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const security = page.getByRole('button', { name: /^Security/ })
  const positions = await security.evaluate(async (trigger: HTMLButtonElement) => {
    const body = document.getElementById(trigger.getAttribute('aria-controls')!)!
    const next = trigger.parentElement!.nextElementSibling!
    const top = () => next.getBoundingClientRect().top + window.scrollY
    const sample = async () => {
      const start = top()
      trigger.click()
      await new Promise(resolve => requestAnimationFrame(resolve))
      const transition = body.getAnimations()[0]
      if (!transition) throw new Error('Expected the accordion height to animate')
      transition.pause()
      transition.currentTime = Number(transition.effect!.getTiming().duration) / 2
      const middle = top()
      transition.finish()
      return [start, middle, top()]
    }
    return { opening: await sample(), closing: await sample() }
  })
  const [closed, opening, open] = positions.opening
  const [beforeClose, closing, afterClose] = positions.closing
  expect(opening).toBeGreaterThan(closed)
  expect(opening).toBeLessThan(open)
  expect(closing).toBeLessThan(beforeClose)
  expect(closing).toBeGreaterThan(afterClose)
  expect(afterClose).toBeCloseTo(closed)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await security.press('Enter')
  await expect(security).toHaveAttribute('aria-expanded', 'true')
  expect(await security.evaluate(trigger => trigger.nextElementSibling!.getAnimations().length)).toBe(0)
})

test('profile particles follow locally while the logo responds across the page', async ({ context, page }) => {
  await mockHub(context); await login(page)
  await page.getByRole('link', { name: /My profile/ }).click()
  const hero = page.locator('.hub-profile-hero')
  const mark = hero.locator('.hub-profile-watermark')
  const canvas = hero.locator('canvas')
  await expect(mark).toHaveCSS('transform', 'none')
  const averageX = () => canvas.evaluate((element: HTMLCanvasElement) => {
    const { width, height } = element
    const pixels = element.getContext('2d')!.getImageData(0, 0, width, height).data
    let total = 0, weighted = 0
    for (let pixel = 0; pixel < width * height; pixel++) {
      const alpha = pixels[pixel * 4 + 3]
      total += alpha
      weighted += (pixel % width) * alpha
    }
    return weighted / total / width
  })
  const logoX = () => mark.evaluate(element => new DOMMatrixReadOnly(getComputedStyle(element).transform).m41)
  const bounds = (await hero.boundingBox())!
  const logo = (await mark.boundingBox())!
  expect(Math.abs(logo.y + logo.height / 2 - bounds.y - bounds.height / 2)).toBeLessThan(1)
  await hero.hover({ position: { x: bounds.width * 0.2, y: bounds.height * 0.5 } })
  await expect.poll(averageX).toBeLessThan(0.35)
  await expect.poll(logoX).toBeLessThan(-13)

  await page.mouse.move(page.viewportSize()!.width * 0.9, bounds.y - 20)
  await expect.poll(logoX).toBeGreaterThan(24)
  await expect.poll(averageX).toBeGreaterThan(0.39)
  await expect(mark).toHaveCSS('transform', 'none')

  const scrollResponse = await mark.evaluate(async element => {
    const matrix = () => new DOMMatrixReadOnly(getComputedStyle(element).transform)
    const degrees = () => Math.atan2(matrix().b, matrix().a) * 180 / Math.PI
    const startAngle = degrees()
    const scrollStart = window.scrollY
    window.scrollTo({ top: scrollStart + 48, behavior: 'instant' })
    let lift = 0, tilt = 0
    const end = performance.now() + 400
    while (performance.now() < end) {
      await new Promise(resolve => requestAnimationFrame(resolve))
      lift = Math.max(lift, Math.abs(matrix().f))
      tilt = Math.max(tilt, degrees() - startAngle)
    }
    window.scrollTo({ top: scrollStart, behavior: 'instant' })
    return { lift, tilt }
  })
  expect(scrollResponse.tilt).toBeGreaterThan(1)
  expect(scrollResponse.lift).toBeLessThan(9)

  await expect(mark).toHaveCSS('transform', 'none')

  const touch = await context.newCDPSession(page)
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart', touchPoints: [{ x: bounds.x + bounds.width * 0.78, y: bounds.y + bounds.height * 0.3 }],
  })
  await expect.poll(averageX).toBeGreaterThan(0.65)
  await expect.poll(logoX).toBeGreaterThan(13)
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(mark).toHaveCSS('transform', 'none')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(mark).toHaveCSS('transform', 'none')
  await expect(async () => {
    const still = await canvas.evaluate(async (element: HTMLCanvasElement) => {
      const initial = element.toDataURL()
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return element.toDataURL() === initial
    })
    expect(still).toBe(true)
  }).toPass()
})
test('wrong PIN and rate limit have usable states and no automatic login retry', async ({ context, page }) => {
  const calls = await mockHub(context, { limited: true }); await login(page)
  await expect(page.getByRole('alert')).toContainText('Too many attempts')
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeDisabled()
  await expect(page.getByLabel('Four-digit PIN', { exact: true })).toHaveValue('4826')
  expect(calls.filter(call => call.path.endsWith('/hub/login/'))).toHaveLength(1)
})
test('wrong credentials preserve the public screen', async ({ context, page }) => {
  await mockHub(context)
  let finishLogin!: () => void
  const loginPending = new Promise<void>(resolve => { finishLogin = resolve })
  await page.route('**/hub/login/', async route => {
    await loginPending
    await route.fallback()
  })
  await page.goto(origin)
  const mark = page.locator('.hub-intro-mark svg')
  await expect(mark).toBeVisible()
  const artworkGeometry = () => mark.evaluate((svg: SVGSVGElement) => {
    const { a, d, e, f } = svg.getCTM()!
    return { scaleX: a, scaleY: d, offsetX: e, offsetY: f }
  })
  const idleGeometry = await artworkGeometry()
  await page.getByLabel('Phone number', { exact: true }).fill('1099998876')
  await page.getByLabel('Four-digit PIN', { exact: true }).fill('7392')
  try {
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(mark.locator('.ld-arc')).toHaveCount(1)
    expect(await artworkGeometry()).toEqual(idleGeometry)
  } finally {
    finishLogin()
  }
  await expect(page.getByRole('alert')).toContainText('not accepted')
  await expect(mark.locator('.er-shake')).toHaveCount(1)
  expect(await artworkGeometry()).toEqual(idleGeometry)
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByLabel('Phone number', { exact: true })).toHaveValue('')
  await expect(page.getByLabel('Phone number', { exact: true })).toBeFocused()
  await expect(page.getByLabel('Four-digit PIN', { exact: true })).toHaveValue('')
  await expect(page.locator('.hub-intro-response')).toBeVisible()
  await expect(page.locator('.hub-intro-response')).toHaveCSS('border-inline-start-width', '3px')
  await expect(page.locator('.hub-intro-falling > span').first()).toHaveCSS('opacity', '0')
  await page.getByRole('button', { name: 'العربية', exact: true }).click()
  await expect(page.locator('.hub-intro-response')).toContainText('لم تُقبل بيانات الدخول')
  await expect(page.getByRole('alert')).toContainText('لم تُقبل بيانات الدخول')
  await page.setViewportSize({ width: 390, height: 530 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const compact = page.locator('.hub-auth-compact-feedback')
  await expect(compact).toBeVisible()
  await expect(compact).toContainText('لم تُقبل بيانات الدخول')
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await expect(compact).toContainText('not accepted')
  await expect(page.getByRole('alert')).toContainText('not accepted')
  await expect(page.locator('.hub-intro')).toBeHidden()
  await expect(page.getByRole('alert')).toHaveCount(1)
})
test('signup verifies SMS then email with one challenge, and never logs in', async ({ context, page }) => {
  const calls = await mockHub(context); await registration(page)
  await expect(page.getByRole('heading', { name: 'Verify your phone' })).toBeVisible()
  await verify(page, '000000'); await expect(page.getByRole('alert')).toContainText('verification code')
  await verify(page); await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible()
  await expect(page.getByLabel('Verification code')).toHaveValue('')
  await verify(page); await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Your account is ready')
  expect(calls.find(call => call.path.endsWith('/signup/'))?.body?.date_of_birth).toBe('24-01-2005')
  expect(calls.filter(call => call.path.endsWith('/signup/verify/')).every(call => call.body?.challenge_id === challengeId)).toBe(true)
  expect(calls.filter(call => call.path.endsWith('/hub/login/'))).toHaveLength(0)
})
test('resend warning restarts registration without retaining PINs', async ({ context, page }) => {
  const calls = await mockHub(context); await registration(page)
  await page.getByRole('button', { name: 'Send a new code' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('phone and email again')
  await page.getByRole('button', { name: 'Start again', exact: true }).click()
  await expect(page.getByLabel('Four-digit PIN', { exact: true })).toHaveValue('')
  await expect(page.getByLabel('Confirm PIN', { exact: true })).toHaveValue('')
  await expect(page.getByLabel('Email address')).toHaveValue('hub-test@example.test')
  expect(calls.filter(call => call.path.endsWith('/signup/'))).toHaveLength(1)
})
test('verification expiry blocks code submission', async ({ context, page }) => {
  await mockHub(context); await page.clock.install(); await registration(page); await page.clock.fastForward(301000)
  await expect(page.getByText(/This request has expired/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Verify code' })).toBeDisabled()
})

test('camera stops when hidden, and signup warns only after entering data', async ({ context, page }) => {
  await mockHub(context); await page.goto(`${origin}/signup`)
  const blank = await page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); return dispatchEvent(event) })
  expect(blank).toBe(true)
  await page.getByLabel('First name').fill('Ahmed')
  const dirty = await page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); return dispatchEvent(event) })
  expect(dirty).toBe(false)
  page.once('dialog', dialog => dialog.accept())
  await page.goto(origin); await page.getByLabel('Phone number', { exact: true }).fill('01099998876'); await page.getByLabel('Four-digit PIN', { exact: true }).fill('4826'); await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('link', { name: /Sign in to kiosk/ }).click()
  await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 500
    ;(window as unknown as { stoppedTracks: number }).stoppedTracks = 0
    navigator.mediaDevices.getUserMedia = async () => {
      const stream = canvas.captureStream(30), frames = setInterval(() => { canvas.getContext('2d')!.fillStyle = 'white'; canvas.getContext('2d')!.fillRect(0, 0, 500, 500) }, 35)
      stream.getTracks().forEach(track => { const stop = track.stop.bind(track); track.stop = () => { clearInterval(frames); (window as unknown as { stoppedTracks: number }).stoppedTracks++; stop() } })
      return stream
    }
  })
  await page.getByRole('button', { name: 'Start camera' }).click()
  await expect(page.getByRole('button', { name: 'Stop camera' })).toBeVisible()
  await expect.poll(() => page.locator('video').evaluate(video => video.readyState)).toBeGreaterThanOrEqual(2)
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
  await expect(page.getByRole('button', { name: 'Start camera', exact: true })).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { stoppedTracks: number }).stoppedTracks)).toBeGreaterThan(0)
})

test('authenticated dashboard/profile fit phone, tablet and desktop in both languages', async ({ context, page }) => {
  await mockHub(context); await login(page)
  for (const language of ['en', 'ar']) {
    if (language === 'ar') await page.getByRole('button', { name: 'العربية', exact: true }).click()
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      for (const route of ['dashboard', 'profile']) {
        await page.goto(`${origin}/${route}`); await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        if (process.env.E2E_VISUAL === 'true') await page.screenshot({ path: `test-results/hub-${route}-${language}-${width}.png`, fullPage: true })
      }
    }
  }
})
test('PIN recovery rejects weak PIN then returns to login with no automatic session', async ({ context, page }) => {
  const calls = await mockHub(context); await page.goto(`${origin}/forgot-pin`)
  await page.getByLabel('Phone number').fill('01099998876'); await page.getByRole('button', { name: 'Send verification code' }).click(); await verify(page)
  await page.getByLabel('New four-digit PIN').fill('1111'); await page.getByLabel('Confirm PIN').fill('1111'); await page.getByRole('button', { name: 'Reset PIN' }).click()
  await expect(page.getByText('Choose a less predictable PIN.')).toBeVisible()
  await page.getByLabel('New four-digit PIN').fill('7392'); await page.getByLabel('Confirm PIN').fill('7392'); await page.getByRole('button', { name: 'Reset PIN' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible(); await expect(page.getByRole('status')).toContainText('changed')
  expect(calls.filter(call => call.path.endsWith('/hub/login/'))).toHaveLength(0)
})
test('logout failure clears personal state and does not silently restore this running tab', async ({ context, page }) => {
  const calls = await mockHub(context, { offlineLogout: true }); await login(page)
  await expect(page.getByRole('heading', { name: 'Hello, Hub' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('not confirmed')
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Create account', exact: true }).click()
  expect(calls.filter(call => call.path.endsWith('/hub/refresh/'))).toHaveLength(1)
})
test('two tabs serialize rotating refreshes and remote logout clears identity', async ({ context, page }) => {
  const calls = await mockHub(context, { shortAccess: true }); await login(page)
  await expect(page.getByRole('heading', { name: 'Hello, Hub' })).toBeVisible()
  const second = await context.newPage(); await second.goto(origin); await expect(second.getByRole('heading', { name: 'Hello, Hub' })).toBeVisible()
  await Promise.all([page.goto(`${origin}/profile`), second.goto(`${origin}/profile`)])
  await expect(page.getByText(customer.email, { exact: true })).toBeVisible(); await expect(second.getByText(customer.email, { exact: true })).toBeVisible()
  expect(calls.filter(call => call.path.endsWith('/hub/refresh/')).length).toBeGreaterThan(2)
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(second.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible()
})
test('a real decoded camera QR automatically signs in without confirmation; camera tracks stop', async ({ context, page }) => {
  const calls = await mockHub(context); await login(page)
  await page.getByRole('link', { name: /Sign in to kiosk/ }).click(); await fakeCamera(page)
  await page.getByRole('button', { name: 'Start camera' }).click()
  await expect(page.getByText('Test Terminal', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Approve login' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Reject', exact: true })).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { stoppedTracks: number }).stoppedTracks)).toBeGreaterThan(0)
  await expect(page.getByRole('status')).toContainText('now signed in', { timeout: 8000 })
  expect(calls.filter(call => call.path.endsWith('/confirm/'))).toHaveLength(1)
})
test('an invalid or expired scan never submits automatic approval', async ({ context, page }) => {
  const calls = await mockHub(context, { qrScanFails: true }); await login(page); await page.getByRole('link', { name: /Sign in to kiosk/ }).click(); await fakeCamera(page); await page.getByRole('button', { name: 'Start camera' }).click()
  await expect(page.getByRole('alert')).toContainText('Check the entered details')
  expect(calls.filter(call => call.path.endsWith('/confirm/'))).toHaveLength(0)
})

test('an uncertain automatic approval polls status without replay or false success', async ({ context, page }) => {
  const calls = await mockHub(context, { qrApprovalFails: true }); await login(page); await page.getByRole('link', { name: /Sign in to kiosk/ }).click(); await fakeCamera(page); await page.getByRole('button', { name: 'Start camera' }).click()
  await expect(page.getByRole('alert')).toContainText('sign-in could not be confirmed')
  await expect.poll(() => calls.filter(call => call.path === `/api/v1/auth/customers/hub/qr-login/${challengeId}/`).length, { timeout: 8000 }).toBeGreaterThan(1)
  expect(calls.filter(call => call.path.endsWith('/confirm/'))).toHaveLength(1)
  await expect(page.getByRole('status')).not.toContainText('now signed in')
  await expect(page.getByRole('button', { name: 'Scan another QR' })).toBeEnabled()
})

test('a lost automatic approval response reconciles completion without approving twice', async ({ context, page }) => {
  const calls = await mockHub(context, { qrApprovalResponseLost: true }); await login(page); await page.getByRole('link', { name: /Sign in to kiosk/ }).click(); await fakeCamera(page); await page.getByRole('button', { name: 'Start camera' }).click()
  await expect(page.getByRole('status')).toContainText('now signed in', { timeout: 8000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(calls.filter(call => call.path.endsWith('/confirm/'))).toHaveLength(1)
})
test('camera permission failure is explained', async ({ context, page }) => {
  await mockHub(context); await login(page); await page.getByRole('link', { name: /Sign in to kiosk/ }).click()
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError') } })
  await page.getByRole('button', { name: 'Start camera' }).click(); await expect(page.getByRole('alert')).toContainText('denied')
})
test('Arabic uses RTL with English stored identity and only language persisted', async ({ context, page }) => {
  await mockHub(context); await login(page); await page.getByRole('button', { name: 'العربية', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl'); await expect(page.getByRole('heading', { level: 1 })).toContainText('Hub')
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['have:hub:language'])
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
})

test.describe('real backend Hub smoke tests', () => {
  test.skip(process.env.E2E_REAL !== 'true', 'Requires the dedicated local test customer and Terminal in the kiosk guide.')
  test.describe.configure({ mode: 'serial' })
  test('real login, profile, reload and logout', async ({ page }) => {
    await login(page)
    await expect(page.getByRole('heading', { name: 'Hello, Kiosk' })).toBeVisible()
    await page.getByRole('link', { name: /My profile/ }).click()
    await expect(page.getByText('kiosk-tester@example.test', { exact: true })).toBeVisible()
    await page.reload(); await expect(page.getByText('kiosk-tester@example.test', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible()
    const ended = await page.request.post(origin + '/api/v1/auth/customers/hub/refresh/', { headers: { 'X-CSRFToken': (await (await page.request.get(origin + '/api/v1/auth/csrf/')).json()).csrf_token } })
    expect(ended.status()).toBe(401)
  })
  test('real Hub scanner automatically signs the actual kiosk in', async ({ context, page }) => {
    await login(page); await expect(page.getByRole('heading', { name: 'Hello, Kiosk' })).toBeVisible()
    const kiosk = await context.newPage()
    try {
      const selector = process.env.TERMINAL_HAVE_TEST_001_SIMULATOR_ID
      await kiosk.goto(`http://localhost:5173/${selector ? `?terminal=${selector}` : ''}`); await kiosk.getByRole('button', { name: /Touch to start/ }).click()
      await kiosk.getByRole('button', { name: /Continue in English/ }).click()
      await kiosk.getByRole('button', { name: /Sign in with PIN/ }).click()
      await kiosk.getByRole('button', { name: 'Or sign in with H.A.V.E Hub QR code', exact: true }).click()
      const qr = await generateFixtureQr(kiosk)
      await page.getByRole('link', { name: /Sign in to kiosk/ }).click(); await fakeCamera(page, qr.qr_payload)
      await page.getByRole('button', { name: 'Start camera' }).click()
      await expect(page.getByRole('button', { name: 'Approve login' })).toHaveCount(0)
      await expect(kiosk.getByRole('heading', { name: 'Hello Kiosk' })).toBeVisible({ timeout: 10000 })
      await expect(page.getByRole('status')).toContainText('now signed in', { timeout: 10000 })
      await kiosk.getByRole('button', { name: 'Start over', exact: true }).click()
      await expect(kiosk.getByRole('button', { name: /Touch to start/ })).toBeVisible()
    } finally { await page.getByRole('button', { name: 'Sign out', exact: true }).click(); await kiosk.close() }
  })
})
