import { createServer, request } from 'node:http'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { forwardingHeaders, requestOrigin } from './development-access.ts'

export const ports = { kiosk: 5173, hub: 5174, advisor: 5175, admin: 5176 }
const appNames = { kiosk: 'Terminal', hub: 'Hub', advisor: 'Advisor', admin: 'Admin' }
const appNamesAr = { kiosk: 'تيرمنال', hub: 'هَب', advisor: 'المستشار', admin: 'الإدارة' }
const modes = ['live', 'draining', 'maintenance']
const stateName = '/.well-known/have-app-status'
const assetsPrefix = '/.well-known/have-recovery/'
const orderId = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
const hubOrderPage = new RegExp(`^/orders/${orderId}/?$`)
const providerPath = new RegExp(`^/api/v1/payments/(kashier/webhook|return/${orderId})/$`)
const hubContinuation = new RegExp(`^/api/v1/(hub/orders/${orderId}/(?:resume/|cancel/)?|auth/customers/hub/(?:login|me|refresh|logout)/|auth/csrf/)$`)
const ownerPath = /^\/api\/v1\/(?:owner(?:\/|$)|auth\/owners(?:\/|$))/i
const advisorPath = /^\/api\/v1\/(?:advisor(?:\/|$)|auth\/doctors(?:\/|$))/i
const recoveryAssets = {
  'page.css': ['text/css', new URL('../shared/src/brand/error-page.css', import.meta.url)],
  'page.js': ['text/javascript', new URL('./frontend-recovery.js', import.meta.url)],
  'mark.svg': ['image/svg+xml', new URL('../shared/src/brand/mark-light.svg', import.meta.url)],
  'cracked.svg': ['image/svg+xml', new URL('./mark-cracked.svg', import.meta.url)],
}

function json(response, status, body, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers })
  response.end(JSON.stringify(body))
}

export function homePath(app, url) {
  const params = new URLSearchParams()
  const selected = url.searchParams.get('terminal')
  if (app === 'kiosk' && /^[a-f0-9]{32}$/.test(selected ?? '')) params.set('terminal', selected)
  if (url.searchParams.get('lang') === 'ar') params.set('lang', 'ar')
  return `${app === 'advisor' ? '/advisor/' : '/'}${params.size ? `?${params}` : ''}`
}

function recoveryPage(req, response, app, url, maintenance) {
  const explicit = url.searchParams.get('lang')
  const language = app !== 'admin' && (explicit === 'ar' || explicit !== 'en' && /^ar\b/i.test(req.headers['accept-language'] || '')) ? 'ar' : 'en'
  const prefix = app === 'advisor' ? '/advisor' : ''
  const title = language === 'ar'
    ? `${appNamesAr[app]} ${maintenance ? 'قيد الصيانة حاليًا' : 'غير متاح مؤقتًا'}`
    : `H.A.V.E ${appNames[app]} is ${maintenance ? 'in maintenance at the moment' : 'temporarily unavailable'}`
  const description = language === 'ar' ? 'يرجى المحاولة بعد قليل.' : 'Please try again shortly.'
  const action = language === 'ar' ? 'تحقّق من التوفّر' : 'Check availability'
  const home = homePath(app, url).replaceAll('&', '&amp;')
  const alternate = new URL(homePath(app, url), 'http://local.invalid')
  alternate.searchParams.set('lang', language === 'ar' ? 'en' : 'ar')
  response.writeHead(503, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '15',
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
  })
  response.end(req.method === 'HEAD' ? undefined : `<!doctype html>
<html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<link rel="stylesheet" href="${prefix}${assetsPrefix}page.css">
<style>
body{margin:0;font:16px/1.5 system-ui,sans-serif}
.have-error-page[data-product=kiosk]{margin-inline:auto;max-inline-size:1024px;block-size:auto;min-block-size:min(600px,100dvh)}
.have-error-art img{grid-area:1/1;inline-size:142px;block-size:142px}
.have-outage-intact{animation:outage-shake .45s ease-out both}
.have-outage-cracked{animation:outage-cracked .45s step-end both}
.have-recovery-language{color:var(--error-action);font-weight:650}
@keyframes outage-shake{0%,80%{opacity:1;transform:none}20%,60%{transform:translateX(3px) rotate(3deg)}40%{transform:translateX(-3px) rotate(-3deg)}100%{opacity:0;transform:scale(.96)}}
@keyframes outage-cracked{from{opacity:0}to{opacity:1}}
@media(prefers-reduced-motion:reduce){.have-outage-intact{display:none}.have-outage-cracked{animation:none}}
</style></head><body><main class="have-error-page" data-product="${app}"><section class="have-error-card">
<div class="have-error-art" aria-hidden="true"><img src="${prefix}${assetsPrefix}mark.svg" alt=""${maintenance ? '' : ' class="have-outage-intact"'}>
${maintenance ? '' : `<img src="${prefix}${assetsPrefix}cracked.svg" alt="" class="have-outage-cracked">`}</div>
<h1>${title}</h1><p>${description}</p>
<a class="have-error-action" href="${home}">${action}</a>
${app === 'admin' ? '' : `<a class="have-recovery-language" href="${alternate.pathname}${alternate.search.replaceAll('&', '&amp;')}" lang="${language === 'ar' ? 'en' : 'ar'}">${language === 'ar' ? 'English' : 'العربية'}</a>`}
</section></main>${maintenance ? `<script defer src="${prefix}${assetsPrefix}page.js" data-status="${prefix}${stateName}"></script>` : ''}</body></html>`)
}

function isDocument(req, path) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false
  const destination = req.headers['sec-fetch-dest']
  return destination ? destination === 'document' || destination === 'iframe'
    : req.headers.accept?.includes('text/html') || !/\.[\w-]+$/.test(path)
}

function blockedByMaintenance(mode, app, path, api, document, method) {
  if (mode === 'live' || !mode) return false
  if (mode === 'maintenance' || app === 'advisor' || app === 'admin') return true
  if (api) {
    if (app === 'hub') return method !== 'GET' && !hubContinuation.test(path)
    return path === '/api/v1/terminals/sessions/'
  }
  if (!document) return false // A continuing page still needs its modules and styles.
  return app === 'hub' ? path !== '/orders' && path !== '/orders/' && !hubOrderPage.test(path) : path !== '/payment-return'
}

function trustedHeaders(headers, upgrade = false) {
  const copy = { ...headers }
  for (const name of String(copy.connection || '').split(',')) delete copy[name.trim().toLowerCase()]
  for (const name of ['connection', 'proxy-authorization', 'proxy-connection', 'keep-alive', 'transfer-encoding', 'te', 'trailer', 'upgrade', 'forwarded', 'x-forwarded-proto', 'x-forwarded-for', 'x-forwarded-host', 'x-have-forwarded-proto', 'x-terminal-serial', 'x-terminal-key']) delete copy[name]
  if (upgrade) { copy.connection = 'Upgrade'; copy.upgrade = 'websocket' }
  return copy
}

function forward(req, response, target, { path, port, backend, media, owner, onFailure, onResponse }) {
  const headers = trustedHeaders(req.headers)
  if (backend) {
    forwardingHeaders({ removeHeader: name => delete headers[name.toLowerCase()], setHeader: (name, value) => { headers[name.toLowerCase()] = value } }, req.headers.host, port)
    if (media) {
      delete headers.cookie
      delete headers.authorization
    } else if (!owner && headers.cookie) {
      headers.cookie = headers.cookie.split(';').map(value => value.trim()).filter(value => value && !/^(?:sessionid|have_owner_session)=/i.test(value)).join('; ')
    }
  }
  const outgoing = request(target, { path, method: req.method, headers }, incoming => {
    if (!onResponse(incoming)) { incoming.resume(); return }
    response.writeHead(incoming.statusCode || 502, incoming.headers)
    incoming.on('error', () => response.destroy())
    incoming.pipe(response)
  })
  outgoing.setTimeout(65_000, () => outgoing.destroy())
  outgoing.on('error', () => { if (!response.headersSent) onFailure(); else response.destroy() })
  response.once('close', () => { if (!response.writableFinished) outgoing.destroy() })
  req.pipe(outgoing)
}

export function createAppGateway(app, { getMode, backend, upstream, originFor = requestOrigin, localPort = ports[app] }) {
  const server = createServer(async (req, response) => {
    const origin = originFor(req.headers.host, localPort)
    if (!origin) return json(response, 403, { detail: 'Untrusted app host.' })
    let url, path
    try {
      if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) throw new Error('Invalid path')
      url = new URL(req.url, 'http://local.invalid')
      path = decodeURIComponent(url.pathname).replaceAll('\\', '/')
      if (path !== url.pathname && /^\/(?:api|internal)\b/i.test(path)) throw new Error('Invalid API path')
    } catch { return json(response, 400, { detail: 'Invalid path.' }) }
    const owner = app === 'admin'
    if (/^\/internal(?:\/|$)/i.test(path) || !owner && ownerPath.test(path)) return json(response, 404, { detail: 'Not found.' })
    if (ownerPath.test(path)) {
      let refererOrigin
      try { if (req.headers.referer) refererOrigin = new URL(req.headers.referer).origin }
      catch { refererOrigin = 'invalid' }
      if (req.headers.origin && req.headers.origin !== origin || refererOrigin && refererOrigin !== origin) {
        return json(response, 403, { detail: 'Use the private Owner application origin.' })
      }
    }

    const api = /^\/api(?:\/|$)/i.test(path)
    const product = api && advisorPath.test(path) && !owner ? 'advisor' : app
    const prefix = app === 'advisor' && path.startsWith('/advisor/') ? '/advisor' : ''
    const mode = getMode(product)
    if (path === prefix + stateName) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(response, 405, { detail: 'Method not allowed.' })
      return json(response, mode ? 200 : 503, { app, mode: mode || 'unknown' }, {
        'Cache-Control': 'public, max-age=2', 'X-Have-App-Status': '1',
      })
    }
    if (path.startsWith(prefix + assetsPrefix)) {
      const asset = recoveryAssets[path.slice((prefix + assetsPrefix).length)]
      if (!asset || typeof asset[0] !== 'string') return json(response, 404, { detail: 'Not found.' })
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(response, 405, { detail: 'Method not allowed.' })
      try {
        const body = await readFile(asset[1]); response.writeHead(200, { 'Cache-Control': 'public, max-age=300', 'Content-Type': asset[0], 'X-Content-Type-Options': 'nosniff' }); response.end(body)
      } catch { json(response, 404, { detail: 'Not found.' }) }
      return
    }
    const systemApi = providerPath.test(path) || path === '/api/v1/health/'
    const media = path.startsWith('/media/')
    const document = !api && !media && isDocument(req, path)
    if (app === 'advisor' && document && path === '/' && mode === 'live') {
      response.writeHead(302, { Location: '/advisor/' + url.search }); response.end(); return
    }
    if (!systemApi && blockedByMaintenance(mode, product, path, api, document, req.method)) {
      if (document) return recoveryPage(req, response, app, url, true)
      return json(response, 503, { detail: 'This app is in maintenance at the moment. Please try again shortly.', code: 'frontend_maintenance' }, { 'Retry-After': '15' })
    }
    // Keep payment returns and Advisor's same-origin APIs independent of the
    // Hub process. The Terminal device boundary still lives in its Vite proxy.
    const useBackend = systemApi || (api || media) && app !== 'kiosk'
    const unavailable = () => document ? recoveryPage(req, response, app, url, false)
      : json(response, 503, { detail: 'This service is temporarily unavailable. Please try again shortly.' }, { 'Retry-After': '15' })
    if (!mode && document) return unavailable()
    forward(req, response, useBackend ? backend : upstream, {
      path: req.url, port: localPort, backend: useBackend, media, owner, onFailure: unavailable,
      onResponse: incoming => {
        if (document && incoming.statusCode >= 500) { unavailable(); return false }
        return true
      },
    })
  })
  server.on('upgrade', (req, socket, head) => {
    const origin = originFor(req.headers.host, localPort)
    if (!origin || req.headers.origin !== origin || req.headers['sec-websocket-protocol'] !== 'vite-hmr'
        || getMode(app) === 'maintenance' || !req.url?.startsWith('/') || req.url.startsWith('//')) {
      socket.destroy(); return
    }
    const outgoing = request(upstream, { path: req.url, headers: trustedHeaders(req.headers, true) })
    outgoing.on('upgrade', (incoming, upstreamSocket, upstreamHead) => {
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${incoming.rawHeaders.reduce((result, value, index) => result + value + (index % 2 ? '\r\n' : ': '), '')}\r\n`)
      if (upstreamHead.length) socket.write(upstreamHead)
      if (head.length) upstreamSocket.write(head)
      upstreamSocket.on('error', () => socket.destroy())
      socket.once('close', () => upstreamSocket.destroy())
      socket.pipe(upstreamSocket).pipe(socket)
    })
    outgoing.on('response', incoming => { incoming.resume(); socket.destroy() })
    outgoing.on('error', () => socket.destroy())
    socket.on('error', () => outgoing.destroy())
    outgoing.setTimeout(5000, () => outgoing.destroy())
    outgoing.end()
  })
  return server
}

function validModes(value) {
  return value && Object.keys(ports).every(app => modes.includes(value[app]))
}

export function coalesceModeRefresh(read) {
  let running
  let dirty = false
  return function refresh() {
    dirty = true
    if (!running) {
      running = (async () => {
        try {
          while (dirty) {
            dirty = false
            await read()
          }
        } finally { running = undefined }
      })()
    }
    return running
  }
}

export async function subscribeToModeChanges(refresh, { client: suppliedClient, channel = 'have:frontend-modes:changed' } = {}) {
  const { createClient } = await import('@redis/client')
  const client = suppliedClient ?? createClient({
    url: process.env.REDIS_URL || 'redis://redis:6379/0',
    socket: { connectTimeout: 3000, keepAlive: true },
  })
  let subscribed = false
  let subscribing = false
  client.on('error', () => {}) // The minute refresh covers Redis outages.
  client.on('ready', async () => {
    if (subscribing) return
    subscribing = true
    try {
      // The client restores registered subscriptions before emitting ready.
      if (!subscribed) {
        await client.subscribe(channel, () => { void refresh() })
        subscribed = true
      }
      await refresh()
    } catch { /* Reconnect or the minute refresh will recover. */ }
    finally { subscribing = false }
  })
  await client.connect()
  return client
}

async function main() {
  const backend = new URL(process.env.BACKEND_ORIGIN || 'http://backend:8000')
  const file = process.env.FRONTEND_MODE_FILE || '/var/lib/have-gateway/modes.json'
  let lastKnown = {}
  try {
    const saved = JSON.parse(await readFile(file, 'utf8'))
    if (validModes(saved)) lastKnown = saved
  } catch { /* A cold gateway waits for a valid snapshot. */ }
  const refresh = coalesceModeRefresh(async () => {
    try {
      const response = await fetch(new URL('/internal/frontend-modes/', backend), { headers: { Host: 'localhost:8000' }, signal: AbortSignal.timeout(1500) })
      if (!response.ok) return
      const next = await response.json()
      if (!validModes(next) || Object.keys(ports).every(app => next[app] === lastKnown[app])) return
      await writeFile(file + '.tmp', JSON.stringify(next), { mode: 0o600, flush: true })
      await rename(file + '.tmp', file)
      lastKnown = next
    } catch { /* Retain the last applied state until the backend recovers. */ }
  })
  void subscribeToModeChanges(refresh).catch(() => {
    console.warn('Frontend mode subscription unavailable. Gateway is using its scheduled refresh.')
  })
  await refresh()
  setInterval(refresh, 60_000)
  for (const [app, port] of Object.entries(ports)) {
    createAppGateway(app, { backend, upstream: new URL(`http://${app}:${port}`), getMode: key => lastKnown[key] }).listen(port, '0.0.0.0')
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
