import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { EventEmitter, once } from 'node:events'
import test from 'node:test'
import { coalesceModeRefresh, createAppGateway, subscribeToModeChanges } from './frontend-gateway.mjs'

test('maintenance notifications during an in-flight refresh schedule one trailing read', async () => {
  let count = 0
  let finishFirst
  const first = new Promise(resolve => { finishFirst = resolve })
  const refresh = coalesceModeRefresh(async () => {
    if (++count === 1) await first
  })
  const running = refresh()
  assert.equal(refresh(), running)
  assert.equal(refresh(), running)
  finishFirst()
  await running
  assert.equal(count, 2)
  await refresh()
  assert.equal(count, 3)
})

test('a real Redis subscription refreshes after subscribe, on invalidation and after reconnect', {
  skip: !process.env.TEST_FRONTEND_REDIS_URL,
  timeout: 10_000,
}, async t => {
  const { createClient } = await import('@redis/client')
  const channel = `have:test:frontend-modes:${process.pid}`
  const client = createClient({ url: process.env.TEST_FRONTEND_REDIS_URL, name: channel })
  const publisher = createClient({ url: process.env.TEST_FRONTEND_REDIS_URL })
  t.after(() => { if (client.isOpen) client.destroy(); if (publisher.isOpen) publisher.destroy() })
  await publisher.connect()
  const changes = new EventEmitter()
  const first = once(changes, 'refresh')
  await subscribeToModeChanges(() => { changes.emit('refresh') }, { client, channel })
  await first
  const notified = once(changes, 'refresh')
  assert.equal(await publisher.publish(channel, 'changed'), 1)
  await notified
  const disconnected = new Promise(resolve => client.once('reconnecting', resolve))
  const refreshed = once(changes, 'refresh')
  const listing = await publisher.sendCommand(['CLIENT', 'LIST'])
  const subscriber = listing.split('\n').find(row => row.includes(`name=${channel} `))
  const connectionId = subscriber?.match(/^id=(\d+)/)?.[1]
  assert.ok(connectionId)
  await publisher.sendCommand(['CLIENT', 'KILL', 'ID', connectionId])
  await disconnected
  await refreshed
  const notifiedAgain = once(changes, 'refresh')
  assert.equal(await publisher.publish(channel, 'changed'), 1)
  await notifiedAgain
})

const orderPath = '/orders/3051c9f8-79bb-41ec-a38c-9a4ddfa75b20'
const providerReturn = orderPath.replace('/orders/', '/api/v1/payments/return/') + '/'
const options = { headers: { Accept: 'text/html' }, redirect: 'manual' }

async function open(server, t) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  return new URL(`http://127.0.0.1:${server.address().port}`)
}

async function fixture(t, app, modes) {
  const backend = await open(createServer((req, res) => {
    if (req.url === providerReturn) { res.writeHead(302, { Location: orderPath }); res.end(); return }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ path: req.url, cookie: req.headers.cookie, origin: req.headers.origin }))
  }), t)
  const server = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`Vite ${app} ${req.url}`) })
  const upstream = await open(server, t)
  const gateway = await open(createAppGateway(app, { getMode: key => modes[key] || 'live', backend, upstream,
    originFor: host => `http://${host}` }), t)
  return { gateway, server }
}

for (const [app, name] of Object.entries({ hub: 'Hub', kiosk: 'Terminal', advisor: 'Advisor', admin: 'Admin' })) {
  test(`${name} has a standalone planned and unplanned recovery page`, async t => {
    const modes = {}
    const { gateway, server } = await fixture(t, app, modes)
    const url = new URL(app === 'advisor' ? '/advisor/' : '/', gateway)
    assert.match(await (await fetch(url, options)).text(), /Vite/)
    await new Promise(resolve => server.close(resolve))
    const outage = await fetch(url, options)
    assert.equal(outage.status, 503)
    assert.match(await outage.text(), new RegExp(`${name} is temporarily unavailable`))
    modes[app] = 'maintenance'
    const planned = await fetch(url, options)
    assert.equal(planned.status, 503)
    assert.match(await planned.text(), new RegExp(`${name} is in maintenance at the moment`))
    const status = await fetch(new URL(`${url.pathname}.well-known/have-app-status`, gateway))
    assert.deepEqual(await status.json(), { app, mode: 'maintenance' })
    assert.equal((await fetch(new URL(`${url.pathname}.well-known/have-recovery/mark.svg`, gateway))).status, 200)
  })
}

test('1,000 Hub navigations admit only the 112 checkout URLs during drain', async t => {
  const { gateway } = await fixture(t, 'hub', { hub: 'draining' })
  const requests = Array.from({ length: 1000 }, (_, index) => index < 112 ? orderPath : '/browse')
  let continued = 0, closed = 0
  for (let offset = 0; offset < requests.length; offset += 32) {
    await Promise.all(requests.slice(offset, offset + 32).map(async path => {
      const response = await fetch(new URL(path, gateway), options)
      if (response.status === 200) continued++
      if (response.status === 503) closed++
      await response.text()
    }))
  }
  assert.deepEqual([continued, closed], [112, 888])
})

test('provider returns and Advisor API stay reachable while Hub is down', async t => {
  const { gateway, server } = await fixture(t, 'hub', { hub: 'maintenance' })
  await new Promise(resolve => server.close(resolve))
  const redirect = await fetch(new URL(providerReturn, gateway), options)
  assert.equal(redirect.status, 302)
  assert.equal(redirect.headers.get('location'), orderPath)
  const advisor = await fetch(new URL('/api/v1/advisor/prescriptions/', gateway), {
    headers: { Cookie: 'have_owner_session=fixture; advisor_refresh=sample' },
  })
  assert.equal(advisor.status, 200)
  assert.equal((await advisor.json()).cookie, 'advisor_refresh=sample')
  assert.equal((await fetch(new URL('/api/v1/owner/overview/', gateway))).status, 404)
  assert.equal((await fetch(new URL('/internal/frontend-modes/', gateway))).status, 404)
})

test('Terminal keeps its machine selector and protects only the continuation routes', async t => {
  const { gateway } = await fixture(t, 'kiosk', { kiosk: 'draining' })
  const selector = '0123456789abcdef0123456789abcdef'
  const idle = await fetch(new URL(`/language?terminal=${selector}&lang=ar`, gateway), options)
  assert.equal(idle.status, 503)
  const page = await idle.text()
  assert.match(page, /lang="ar" dir="rtl"/)
  assert.ok(page.includes(`href="/?terminal=${selector}&amp;lang=ar"`))
  assert.equal((await fetch(new URL('/payment-return', gateway), options)).status, 200)
  const start = await fetch(new URL('/api/v1/terminals/sessions/', gateway), { method: 'POST' })
  assert.equal(start.status, 503)
  assert.equal((await start.json()).code, 'frontend_maintenance')
  assert.equal((await fetch(new URL('/api/v1/terminals/sessions/payment/', gateway), { method: 'POST' })).status, 200)
})
