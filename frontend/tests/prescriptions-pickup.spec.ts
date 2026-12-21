import {expect,test,type BrowserContext,type Page} from '@playwright/test'

const rxId='11111111-2222-4333-8444-555555555555'
const orderId='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const code='HAVE-PICKUP:'+'a'.repeat(43)
const customer={id:'HAV-C876-000000000024',account_type:'CUSTOMER',first_name:'Fictional',last_name:'Patient',phone_number:'+201099998876',email:'patient@example.test',date_of_birth:'24-01-2005',phone_verified_at:'2026-10-10T00:00:00Z'}
const terminal={serial_number:'RX-TEST-001',display_name:'Example Kiosk',address_en:'Example Cairo address',address_ar:'عنوان تجريبي',status:'ONLINE',is_disabled:false,latitude:'30.044400',longitude:'31.235700'}

async function selectKiosk(page:Page,serial:string){
 await expect(page.getByRole('region',{name:'Choose a collection Kiosk',exact:true})).toBeVisible()
 const name=serial==='RX-TEST-002'?'Alternative Example Kiosk':'Example Kiosk'
 if(await page.getByRole('button',{name:`Select Kiosk · ${name}`,exact:true}).count()===0)await page.getByRole('button',{name:'Change Kiosk',exact:true}).click()
 await page.getByRole('button',{name:`Select Kiosk · ${name}`,exact:true}).click()
}

async function fixture(context:BrowserContext){
 const orderView = { overrides: {} as Record<string, unknown>, reads: 0, pickupRequests: 0, failPickup: false }
 const state={supply:'none',allNone:false,coverageAll:false,claimed:false,paid:false,status:'PENDING',rxStatus:'ACTIVE',scanned:false,dispenses:0,loseConfirm:false,loseCheckout:false,holdDetail:false,releaseDetail:null as (()=>void)|null,checkoutBodies:[] as Record<string,unknown>[]}
 const lines=[{id:1,product_id:10,name_en:'Fictional prescribed tablets',strength:'100 mg',dosage_form:'Tablets',pack_description:'10 tablets',instructions:'Fictional instructions only',instructions_ar:'تعليمات تجريبية فقط',authorized_packs:3,dispensed_packs:0,held_packs:0,available_packs:3,total_remaining_packs:6,refills_remaining:1,supply_number:1,stock_quantity:3,purchase_limit:3,price:'10.00',image_url:null,unavailable_reason:null},
 {id:2,product_id:11,name_en:'Fictional optional medicine',strength:'5 mg',dosage_form:'Tablets',pack_description:'5 tablets',instructions:'Other fictional instructions',authorized_packs:1,dispensed_packs:0,held_packs:0,available_packs:1,total_remaining_packs:1,refills_remaining:0,supply_number:1,stock_quantity:0,purchase_limit:0,price:'5.00',image_url:null,unavailable_reason:'OUT_OF_STOCK'}]
 const rx=()=>({id:rxId,reference:'HAVE-RX-FICTIONAL',status:state.rxStatus,issued_at:'2026-11-14T12:00:00Z',expires_at:'2028-01-01T12:00:00Z',claimed_at:'2026-11-15T00:00:00Z',doctor:{first_name:'Fictional',last_name:'Doctor',name_ar:'طبيب تجريبي'},clinic:{name:'Example Clinic',name_ar:'عيادة تجريبية'},patient:{first_name:'Fictional',last_name:'Patient',date_of_birth:'2005-01-24'},lines:state.supply==='none'?lines:lines.map(line=>({...line,available_packs:state.supply==='partial'&&line.id===2?1:0,held_packs:state.supply==='collected'||state.supply==='partial'&&line.id===2?0:line.available_packs,total_remaining_packs:state.supply==='partial'&&line.id===2?1:0,dispensed_packs:state.supply==='collected'?line.available_packs:0})),orders:state.paid?[orderId]:[],order_summaries:state.paid?[{id:orderId,order_number:'HAVE-TEST-EXAMPLE',status:state.status,paid_at:new Date().toISOString(),collection_deadline:new Date(Date.now()+86400000).toISOString(),kiosk_name:terminal.display_name,address_en:terminal.address_en,address_ar:terminal.address_ar}]:[]})
 const order=()=>({id:orderId,order_number:'HAVE-TEST-EXAMPLE',status:state.status,channel:'HUB',collection_required:true,cart_preserved:false,payment_state:state.paid?'PAID':'AWAITING_PAYMENT',can_resume:false,customer_id:customer.id,terminal,currency:'EGP',subtotal:'20.00',total:'20.00',customer_payable_amount:'20.00',total_paid:state.paid?'20.00':'0.00',total_refunded:'0.00',email_receipt_to:customer.email,language:'en',print_requested:false,created_at:new Date().toISOString(),expires_at:new Date(Date.now()+900000).toISOString(),paid_at:state.paid?new Date().toISOString():null,collection_deadline:new Date(Date.now()+86400000).toISOString(),completed_at:null,cancellation_reason:'',items:[{id:1,product_id:10,name_en:lines[0]!.name_en,name_ar:'دواء تجريبي',pack_description:'10 tablets',unit_price:'10.00',quantity_requested:2,quantity_dispensed:state.dispenses?2:0,line_total:'20.00',dispense_status:state.dispenses?'SUCCEEDED':'PENDING'}],receipt:null,simulated:true,can_collect:false,payment_status:state.paid?'SUCCEEDED':'PENDING',refund_status:null})
 if(process.env.E2E_REAL_MAP!=='true')await context.route('https://tile.openstreetmap.org/**',route=>route.fulfill({contentType:'text/html',body:'<div style="background:#e4ece7;height:100vh;display:grid;place-items:center;font:16px sans-serif">Test map preview</div>'}))
 await context.route('https://payments.kashier.io/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Hosted test payment</h1>'}))
 await context.route('**/api/v1/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname
  let response:unknown={},status=200
  if(path.endsWith('/csrf/'))response={csrf_token:'fictional-csrf'}
  else if(path.endsWith('/hub/refresh/'))response={access_token:'fictional-access',token_type:'Bearer',expires_in:900,customer}
  else if(path.endsWith('/hub/me/'))response=customer
  else if(path.endsWith('/orders/summary/'))response={awaiting_collection_count:state.paid?1:0,at_terminal_count:0,elsewhere_count:0,awaiting_payment_count:0,collection_terminals:[]}
  else if(path.endsWith('/orders/terminals/'))response=[terminal,{...terminal,serial_number:'RX-TEST-002',display_name:'Alternative Example Kiosk'},{...terminal,serial_number:'RX-TEST-003',display_name:'Empty Kiosk'}]
  else if(path.startsWith('/api/v1/hub/catalogue/'))response={items:[],availability_scope:'TERMINAL',observed_at:new Date().toISOString()}
  else if(path.startsWith('/api/v1/hub/cart/'))response={items:[],total_quantity:0,version:'empty'}
  else if(path==='/api/v1/hub/prescriptions/history/'){
   const view=new URL(req.url()).searchParams.get('view')
   const { lines: medicine, order_summaries: orders, patient: _patient, orders: _ids, ...row }=rx()
   response={
    prescriptions:state.claimed && (view==='current' && state.rxStatus==='ACTIVE' || view==='previous' && state.rxStatus!=='ACTIVE')
      ? [{...row,awaiting_collection:state.paid&&state.status==='PENDING',order_in_progress:orders.some(order=>order.status==='REVIEW_REQUIRED'),has_held_packs:medicine.some(line=>line.held_packs>0)}]:[],
    unclaimed:view==='unclaimed'&&!state.claimed?[{id:rxId,reference:'HAVE-RX-FICTIONAL',issued_at:'2026-11-14T12:00:00Z',expires_at:'2028-01-01T12:00:00Z'}]:[],
    next:null,
   }
  }
  else if(path.endsWith('/coverage/'))response=[{serial_number:terminal.serial_number,coverage:state.allNone?'none':state.coverageAll?'all':'some'},{serial_number:'RX-TEST-002',coverage:state.allNone?'none':'some'},{serial_number:'RX-TEST-003',coverage:'none'}]
  else if(path.endsWith('/claim/')){state.claimed=true;response=rx()}
  else if(path===`/api/v1/hub/prescriptions/${rxId}/`){
   if(state.holdDetail)await new Promise<void>(resolve=>{state.releaseDetail=resolve})
   const detail=rx()
   if(state.coverageAll && new URL(req.url()).searchParams.get('terminal')===terminal.serial_number)detail.lines=detail.lines.map(line=>({...line,stock_quantity:3,purchase_limit:line.available_packs}))
   if(new URL(req.url()).searchParams.get('terminal')==='RX-TEST-003')detail.lines=detail.lines.map(line=>({...line,stock_quantity:0,purchase_limit:0}))
   if(new URL(req.url()).searchParams.get('terminal')==='RX-TEST-002')detail.lines=detail.lines.map(line=>line.id===1?{...line,stock_quantity:1,purchase_limit:1}:line)
   if(state.allNone)detail.lines=detail.lines.map(line=>({...line,stock_quantity:0,purchase_limit:0}))
   response=detail
  }
  else if(path==='/api/v1/hub/prescriptions/checkout/'){state.checkoutBodies.push(req.postDataJSON());if(state.loseCheckout){state.loseCheckout=false;await route.abort();return}response={order:order(),checkout_url:'https://payments.kashier.io/session/fictional?mode=test'}}
  else if(path.endsWith('/pickup-pass/')){
   orderView.pickupRequests++
   if(orderView.failPickup){status=503;response={}}
   else response={code,expires_at:new Date(Date.now()+180000).toISOString(),order_id:orderId}
  }
  else if(path===`/api/v1/hub/orders/${orderId}/`){orderView.reads++;response={...order(),...orderView.overrides}}
  else if(path.endsWith('/pickup/scan/')){state.scanned=true;response={status:'SCANNED',reference_suffix:'EXAMPLE',pack_count:2,expires_at:new Date(Date.now()+180000).toISOString(),phone_number:null}}
  else if(path.endsWith('/pickup/confirm/')){
   if(!state.dispenses)state.dispenses++
   state.status='COMPLETED'
   if(state.loseConfirm){state.loseConfirm=false;await route.abort();return}
   response={status:'COMPLETED',reference_suffix:'EXAMPLE',pack_count:2,expires_at:new Date(Date.now()+180000).toISOString(),phone_number:customer.phone_number}
  }
  else if(path.endsWith('/pickup/dismiss/'))response={status:'DISMISSED',reference_suffix:'EXAMPLE',pack_count:2,expires_at:new Date(Date.now()+180000).toISOString(),phone_number:customer.phone_number}
  else if(path.endsWith('/availability/')||path.endsWith('/heartbeat/'))response={maintenance:false,is_disabled:false,available:true,last_seen_at:null,unavailable_reason:null}
  else if(path.endsWith('/sessions/')){status=201;response={session_id:'fictional-session',session_token:'fictional-guest',idle_expires_in:240}}
  await route.fulfill({status,json:response})
 })
 return Object.assign(state, { orderView })
}

test('claim, choose fewer packs, skip unavailable medicine and pay through existing checkout',async({context,page})=>{
 const state=await fixture(context)
 await page.goto('http://localhost:5174/prescriptions')
 await expect(page.getByText('Fictional prescribed tablets')).toHaveCount(0)
 await page.getByRole('button',{name:'Claim prescription',exact:true}).click()
 await page.getByRole('dialog').getByRole('button',{name:'Claim prescription',exact:true}).click()
 await page.getByRole('link',{name:/Fictional Doctor/}).click()
 await selectKiosk(page,terminal.serial_number)
 const first=page.locator('.hub-rx-medicines article').first()
 await first.getByLabel('Include medicine',{exact:true}).check()
 await first.getByLabel('Packs to buy',{exact:true}).fill('2')
 await expect(page.locator('.hub-rx-medicines article').last().getByLabel('Include medicine',{exact:true})).toBeDisabled()
 await page.getByRole('button',{name:'Review selection',exact:true}).click()
 await page.getByRole('button',{name:'Pay with Kashier',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Hosted test payment'})).toBeVisible()
 expect(state.checkoutBodies[0]).toMatchObject({terminal_serial:terminal.serial_number,lines:[{line_id:1,quantity:2}]})
})

test('an unreadable order returns to Hub home, including on a payment return', async ({ context, page }) => {
  await fixture(context)
  let status = 403
  await page.route(`**/api/v1/hub/orders/${orderId}/`, route => route.fulfill({ status, json: {} }))
  const url = `http://localhost:5174/orders/${orderId}`
  await page.goto(url)
  await expect(page.getByRole('heading', { name: 'You don’t have access to this page' })).toBeVisible()
  await page.getByRole('button', { name: 'Go to home' }).click()
  await expect(page).toHaveURL('http://localhost:5174/dashboard')

  status = 503
  await page.goto(url)
  await expect(page.getByRole('heading', { name: 'We couldn’t connect' })).toBeVisible()
  await page.goto(url + '?payment=return')
  await expect(page.getByRole('heading', { name: 'We couldn’t connect' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /awaiting collection/i })).toHaveCount(0)
  await page.getByRole('button', { name: 'Go to home' }).click()
  await expect(page).toHaveURL('http://localhost:5174/dashboard')
})

test('failed order refresh opens one cracked-logo dialog and retries only the read', async ({ context, page }) => {
  const state = await fixture(context)
  state.paid = true
  const url = `http://localhost:5174/orders/${orderId}`
  await page.goto(url)
  await expect(page.locator('.hub-order-heading')).toBeVisible()
  let fail = true, reads = 0
  await page.route(`**/api/v1/hub/orders/${orderId}/`, async route => {
    reads++
    expect(route.request().method()).toBe('GET')
    if (fail) await route.fulfill({ status: 503, json: { detail: 'Temporarily unavailable.' } })
    else await route.fallback()
  })
  const refresh = page.getByRole('button', { name: 'Refresh', exact: true })
  await refresh.click()
  const dialog = page.getByRole('dialog', { name: 'We couldn’t refresh this order.' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.er-shake').first()).toBeVisible()
  await expect(page.locator('.hub-order-heading')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Try again' })).toBeFocused()
  const bounds = await dialog.boundingBox()
  expect(bounds?.x).toBeGreaterThan(16)
  expect(bounds?.y).toBeGreaterThan(16)
  await page.screenshot({ path: 'test-results/hub-order-refresh-dialog.png' })
  await dialog.getByRole('button', { name: 'Close and continue' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.have-stale-details')).toContainText('Showing the last confirmed details.')
  await refresh.click()
  await expect.poll(() => reads).toBeGreaterThanOrEqual(2)
  await expect(dialog).toHaveCount(0)
  fail = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.have-stale-details')).toHaveCount(0)
  expect(state.checkoutBodies).toHaveLength(0)
})

test('order refresh dialog fits an Arabic phone and has a static reduced-motion crack', async ({ context, page }) => {
  const state = await fixture(context)
  state.paid = true
  await page.addInitScript(() => localStorage.setItem('have:hub:language', 'ar'))
  await page.setViewportSize({ width: 390, height: 750 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`http://localhost:5174/orders/${orderId}`)
  await expect(page.locator('.hub-order-heading')).toBeVisible()
  await page.route(`**/api/v1/hub/orders/${orderId}/`, route => route.fulfill({ status: 503, json: {} }))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  const dialog = page.getByRole('dialog', { name: 'تعذّر تحديث هذا الطلب.' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.er-intact').first()).toHaveCSS('display', 'none')
  expect((await dialog.boundingBox())?.width).toBeLessThan(390)
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('an open Hub order stays visible during a drain until its own flow closes', async ({ context, page }) => {
  const state = await fixture(context)
  state.paid = true
  let mode = 'live', protectedFlow = true
  await page.route('**/.well-known/have-app-status', route => route.fulfill({
    headers: { 'X-Have-App-Status': '1' }, json: { app: 'hub', mode },
  }))
  await page.route(`**/api/v1/hub/orders/${orderId}/`, route => protectedFlow ? route.fallback()
    : route.fulfill({ status: 503, json: { code: 'frontend_maintenance' } }))
  await page.route('http://localhost:5174/', route => route.fulfill({ status: 503, contentType: 'text/html',
    body: '<h1>H.A.V.E Hub is in maintenance at the moment</h1>' }))

  await page.goto(`http://localhost:5174/orders/${orderId}`)
  await expect(page.getByRole('button', { name: 'Show pickup code' })).toBeVisible()
  mode = 'draining'
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByRole('button', { name: 'Show pickup code' })).toHaveCount(0)
  await expect(page.locator('.hub-order-heading')).toBeVisible()
  protectedFlow = false
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'H.A.V.E Hub is in maintenance at the moment' })).toBeVisible()
  expect(state.checkoutBodies).toHaveLength(0)
})

test('paid Hub order offers a short-lived pickup QR and hides it after cancellation',async({context,page})=>{
 const state=await fixture(context);state.paid=true
 await page.goto(`http://localhost:5174/orders/${orderId}`)
 await page.getByRole('button',{name:'Show pickup code',exact:true}).click()
 await expect(page.locator('.hub-pickup-qr svg')).toBeVisible()
 await expect(page.getByRole('timer')).toContainText('2:')
 await page.screenshot({path:'test-results/hub-pickup-code.png',fullPage:true})
 state.status='CANCELLED'
 await page.getByRole('button',{name:'Refresh',exact:true}).click()
 await expect(page.locator('.hub-pickup-code')).toHaveCount(0)
 await expect(page.locator('.hub-order-heading .sd-droop')).toBeVisible()
})

test('paid order prioritizes pickup, keeps the assigned kiosk, and summarizes the purchase', async ({ context, page }) => {
  const state = await fixture(context)
  state.paid = true
  state.claimed = true
  state.supply = 'held'
  state.orderView.overrides = {
    receipt: { receipt_number: 'PRIVATE-RECEIPT-EXAMPLE', email_sent_at: new Date().toISOString() },
  }
  await page.goto('http://localhost:5174/browse')
  await page.getByRole('button', { name: /Alternative Example Kiosk/ }).click()
  await expect(page).toHaveURL(/\/browse\/categories$/)
  await page.getByRole('link', { name: 'H.A.V.E Hub' }).click()
  await page.getByRole('link', { name: 'My prescriptions' }).click()
  await page.getByRole('link', { name: /Fictional Doctor/ }).click()
  await page.getByRole('link', { name: 'View order & pickup QR' }).click()
  const title = page.getByRole('heading', { name: 'Paid · awaiting collection', level: 1 })
  await expect(title).toBeVisible()
  await expect(page.locator('.hub-order-success .sc-nod')).toBeVisible()
  await expect(page.getByText('Time left to collect', { exact: true })).toBeVisible()
  await expect(page.getByText(/Checking this order|Academic demonstration|PRIVATE-RECEIPT-EXAMPLE/)).toHaveCount(0)
  const location = page.getByRole('region', { name: 'Collection location' })
  await expect(location.getByText('Example Cairo address')).toBeVisible()
  await expect(location.getByRole('link', { name: 'Open in Google Maps' })).toHaveAttribute('href', /query=30\.0444%2C31\.2357$/)
  await expect(location.locator('.hub-rx-map-pin')).toBeVisible()
  await location.getByRole('button', { name: /recenter/i }).click()
  const summary = page.getByRole('region', { name: 'Purchase summary' })
  await expect(summary.getByText('Total paid')).toBeVisible()
  await expect(summary.getByText('Receipt emailed to')).toBeVisible()
  await expect(summary.getByText(customer.email)).toBeVisible()
  expect(state.orderView.pickupRequests).toBe(0)
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled()
  expect(state.orderView.pickupRequests).toBe(0)
  await page.goto(`http://localhost:5174/orders/${orderId}?payment=return`)
  await expect(title).toBeVisible()
  await expect(page.getByText(/Checking this order/)).toHaveCount(0)
})

test('collection settings shows both live countdowns and returns focus to the gear', async ({ context, page }) => {
  await page.setViewportSize({ width: 360, height: 720 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const now = new Date('2026-11-21T12:00:00Z')
  await page.clock.install({ time: now })
  const state = await fixture(context)
  state.paid = true
  state.orderView.overrides = {
    paid_at: now.toISOString(),
    collection_reserved_until: new Date(+now + 72 * 3600_000).toISOString(),
    collection_deadline: new Date(+now + 60 * 86400_000).toISOString(),
  }
  await context.route(`**/orders/${orderId}/reservation-request/`, route => route.fulfill({
    json: { items: [], status: null, approved_items: [], alternatives: [], hold_started_at: now.toISOString() },
  }))
  await page.goto(`http://localhost:5174/orders/${orderId}`)
  const gear = page.getByRole('button', { name: 'Collection settings' })
  await gear.click()
  const dialog = page.getByRole('dialog', { name: 'Collection settings' })
  await expect(dialog.getByRole('heading', { name: 'Stock reservation' })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Pickup deadline' })).toBeVisible()
  await expect(dialog.getByText(/^72h 0m$|^71h 59m$/)).toBeVisible()
  await expect(dialog.getByText(/^60d 0h$|^59d 23h$/)).toBeVisible()
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
  await page.clock.fastForward(72 * 3600_000 + 2_000)
  await expect(dialog.getByText('Hold ended', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(gear).toBeFocused()
})

test('pickup generation retries, expires independently, and closes when collection ends', async ({ context, page }) => {
  await page.clock.install()
  const state = await fixture(context)
  state.paid = true
  state.orderView.failPickup = true
  state.orderView.overrides.collection_deadline = new Date(Date.now() + 6 * 60_000).toISOString()
  await page.goto(`http://localhost:5174/orders/${orderId}`)
  const show = page.getByRole('button', { name: 'Show pickup code' })
  await show.click()
  await expect(page.getByRole('alert')).toContainText('Could not create a pickup code')
  state.orderView.failPickup = false
  await show.click()
  await expect(page.locator('.hub-pickup-qr svg')).toBeVisible()
  await expect(page.getByRole('button', { name: /New code in/ })).toBeDisabled()
  await page.clock.fastForward(10_001)
  await expect(page.getByRole('button', { name: 'Generate a new code' })).toBeEnabled()
  expect(state.orderView.pickupRequests).toBe(2)
  await page.clock.fastForward(181_000)
  await expect(page.locator('.hub-pickup-qr svg')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Generate a new code' })).toBeVisible()
  await expect(page.getByText('Time left to collect')).toBeVisible()
  const reads = state.orderView.reads
  await page.clock.fastForward(181_000)
  await expect(page.getByRole('heading', { name: 'Collection window ended' })).toBeVisible()
  await expect(page.locator('.hub-order-heading .sd-droop')).toBeVisible()
  await expect(page.locator('.hub-pickup-code')).toHaveCount(0)
  await expect.poll(() => state.orderView.reads).toBeGreaterThan(reads)
})

test('Arabic phone order fits while showing receipt and refund fallbacks', async ({ context, page }) => {
  const state = await fixture(context)
  state.paid = true
  state.orderView.overrides = {
    email_receipt_to: `${'fictional'.repeat(7)}@example.test`,
    terminal: { ...terminal, address_ar: 'المدخل الرئيسي بجوار الاستقبال في الطابق الأول من المركز الطبي التجريبي' },
    items: [
      { id: 1, name_ar: 'دواء تجريبي متعدد الأسماء لوصفة طبية تجريبية', pack_description: '10 tablets', unit_price: '8.00', quantity_requested: 2, quantity_dispensed: 0, line_total: '16.00' },
      { id: 2, name_ar: 'عبوة تجريبية ثانية', pack_description: '15 ml', unit_price: '4.00', quantity_requested: 1, quantity_dispensed: 0, line_total: '4.00' },
    ],
  }
  await page.setViewportSize({ width: 360, height: 760 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => localStorage.setItem('have:hub:language', 'ar'))
  await page.goto(`http://localhost:5174/orders/${orderId}`)
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  const show = page.getByRole('button', { name: 'عرض رمز الاستلام' })
  await show.focus()
  await expect(show).toBeFocused()
  await show.press('Enter')
  await expect(page.locator('.hub-pickup-qr svg')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await expect(page.getByRole('region', { name: 'ملخص الشراء' }).getByRole('listitem')).toHaveCount(2)
  await page.screenshot({ path: 'test-results/hub-order-detail-ar-phone.png', fullPage: true })

  state.status = 'COMPLETED'
  state.dispenses = 1
  state.orderView.overrides = {
    terminal: { ...terminal, latitude: undefined, longitude: undefined },
    total_refunded: '5.00',
    refund_status: 'SUCCEEDED',
  }
  await page.reload()
  await expect(page.getByRole('heading', { name: 'مكتمل' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'افتح في خرائط Google' })).toHaveAttribute('href', /query=Example%20Cairo%20address$/)
  await expect(page.getByText('5.00 EGP')).toBeVisible()
  await expect(page.getByText('البريد الإلكتروني للإيصال', { exact: true })).toBeVisible()
  await expect(page.locator('.hub-pickup-code')).toHaveCount(0)
})

test('idle Kiosk reads a scanner, confirms once and offers PIN sign-in with phone only',async({context,page})=>{
 const state=await fixture(context);state.paid=true;state.loseConfirm=true
 await page.setViewportSize({width:1024,height:600});await page.goto('http://localhost:5173')
 await expect(page.getByRole('button',{name:/Touch to start/})).toBeVisible()
 await page.keyboard.type(code);await page.keyboard.press('Enter')
 await expect(page.getByRole('heading',{name:'Collect your order'})).toBeVisible()
 await expect(page.getByText('2 packs',{exact:true})).toBeVisible()
 expect(state.dispenses).toBe(0)
 await page.getByRole('button',{name:'Collect order',exact:true}).click()
 await expect(page.getByRole('alert')).toContainText('could not be confirmed')
 await page.getByRole('button',{name:'Collect order',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Order collected'})).toBeVisible()
 expect(state.dispenses).toBe(1)
 await page.getByRole('button',{name:'Sign in',exact:true}).click()
 await expect(page.getByLabel('Egyptian phone number',{exact:true})).toHaveValue('01099998876')
 await page.getByRole('button',{name:'Enter PIN',exact:true}).click()
 await expect(page.getByLabel('Four-digit PIN',{exact:true})).toHaveValue('')
})

test('Not now preserves the paid order and Finish restores idle privacy',async({context,page})=>{
 const state=await fixture(context);state.paid=true
 await page.setViewportSize({width:1024,height:600});await page.goto('http://localhost:5173')
 await expect(page.getByRole('button',{name:/Touch to start/})).toBeVisible()
 await page.keyboard.type(code);await page.keyboard.press('Enter')
 await page.getByRole('button',{name:'Not now',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Your order is still ready for pickup'})).toBeVisible()
 expect(state.status).toBe('PENDING');expect(state.dispenses).toBe(0)
 await page.getByRole('button',{name:'Finish',exact:true}).click()
 await expect(page.getByRole('button',{name:/Touch to start/})).toBeVisible()
 await expect(page.getByText(customer.phone_number,{exact:true})).toHaveCount(0)
})

test('Arabic pickup keeps Arabic during follow-on PIN sign-in', async ({ context, page }) => {
  const state = await fixture(context); state.paid = true
  await page.setViewportSize({ width: 1024, height: 600 })
  await page.goto('http://localhost:5173')
  await expect(page.getByRole('button', { name: /Touch to start/ })).toBeVisible()
  await page.keyboard.type(code); await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'العربية', exact: true }).click()
  const pickup = page.getByRole('dialog', { name: 'استلام طلبك' })
  await expect(pickup).toHaveAttribute('dir', 'rtl')
  if (process.env.E2E_VISUAL === 'true') await page.screenshot({ path: 'test-results/kiosk-pickup-ar.png' })
  await pickup.getByRole('button', { name: 'ليس الآن', exact: true }).click()
  await pickup.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click()
  await expect(page.getByLabel('رقم الهاتف المصري', { exact: true })).toHaveValue('01099998876')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
})

for(const width of [390,820,1440])test(`prescription detail fits ${width}px`,async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.setViewportSize({width,height:900});await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await expect(page.getByRole('heading',{name:'Fictional Patient',exact:true})).toBeVisible()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
 if(process.env.E2E_REAL_MAP==='true')await expect(page.locator('.leaflet-control-attribution').first()).toContainText('OpenStreetMap')
 await page.screenshot({path:`test-results/hub-prescription-${width}.png`,fullPage:true})
})

test('Arabic prescription detail remains readable on a phone and preserves the selected packs',async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.setViewportSize({width:390,height:844})
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await selectKiosk(page,terminal.serial_number)
 await page.locator('.hub-rx-medicines article').first().getByLabel('Packs to buy',{exact:true}).fill('2')
 await page.getByRole('button',{name:'العربية',exact:true}).click()
 await expect(page.locator('html')).toHaveAttribute('dir','rtl')
 await expect(page.locator('.hub-rx-medicines article').first().getByLabel('العبوات المطلوبة',{exact:true})).toHaveValue('2')
 await expect(page.getByText('تعليمات تجريبية فقط',{exact:true})).toBeVisible()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
 await page.screenshot({path:'test-results/hub-prescription-ar-390.png',fullPage:true})
})

test('expired pickup QR disappears and requires an explicit new code',async({context,page})=>{
 await page.clock.install()
 const state=await fixture(context);state.paid=true
 await page.goto(`http://localhost:5174/orders/${orderId}`)
 await page.getByRole('button',{name:'Show pickup code',exact:true}).click()
 await expect(page.locator('.hub-pickup-qr svg')).toBeVisible()
 await page.clock.fastForward(181000)
 await expect(page.locator('.hub-pickup-qr svg')).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Generate a new code',exact:true})).toBeVisible()
})

test('prescription history supports keyboard tabs and readable phone cards',async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.setViewportSize({width:390,height:844})
 await page.goto('http://localhost:5174/prescriptions')
 const current=page.getByRole('tab',{name:/Current/}),previous=page.getByRole('tab',{name:/Previous/})
 await expect(current).toHaveAttribute('aria-selected','true')
 const indicator = page.locator('.hub-rx-tabs')
 await expect(indicator).toHaveAttribute('data-measured', 'true')
 const before = await indicator.evaluate(el => getComputedStyle(el).getPropertyValue('--rx-tab-x'))
 await expect(page.getByRole('link',{name:/Fictional Doctor/})).toBeVisible()
 await current.focus();await page.keyboard.press('ArrowRight')
 await expect(previous).toBeFocused()
 await expect(previous).toHaveAttribute('aria-selected','true')
 await expect.poll(() => indicator.evaluate(el => getComputedStyle(el).getPropertyValue('--rx-tab-x'))).not.toBe(before)
 await expect(page.getByRole('link',{name:/Fictional Doctor/})).toHaveCount(0)
 await page.keyboard.press('Home')
 await expect(current).toBeFocused()
 await expect(page.getByRole('link',{name:/Fictional Doctor/})).toBeVisible()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
 await page.screenshot({path:'test-results/hub-prescriptions-list-390.png',fullPage:true})
 await page.setViewportSize({width:1440,height:1000})
 await page.screenshot({path:'test-results/hub-prescriptions-list-1440.png',fullPage:true})
})

test('Arabic prescription selection moves left and respects reduced motion', async ({ context, page }) => {
  await fixture(context)
  await page.addInitScript(() => localStorage.setItem('have:hub:language', 'ar'))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('http://localhost:5174/prescriptions')
  const strip = page.locator('.hub-rx-tabs')
  const offset = () => strip.evaluate(node => Number.parseFloat(getComputedStyle(node).getPropertyValue('--rx-tab-x')))
  await expect(strip).toHaveAttribute('data-measured', 'true')
  expect(await strip.evaluate(node => getComputedStyle(node, '::before').transitionDuration)).toBe('0s')
  const original = await offset()
  await page.locator('#hub-rx-tab-previous').click()
  await expect.poll(offset).toBeLessThan(original)
})

test('phone purchase separates pack details, explains limits and keeps review reachable',async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.setViewportSize({width:390,height:844})
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 const first=page.locator('.hub-rx-medicines article').first()
 await expect(first.locator('details')).toHaveCount(0)
 await expect(first.getByLabel('Include medicine',{exact:true})).toBeDisabled()
 await selectKiosk(page,terminal.serial_number)
 await first.getByLabel('Include medicine',{exact:true}).check()
 await expect(first).toHaveAttribute('data-selected','true')
 const packs=first.getByLabel('Packs to buy',{exact:true})
 await packs.fill('4')
 await expect(packs).toHaveAttribute('aria-invalid','true')
 await expect(page.getByRole('button',{name:'Review selection',exact:true})).toBeDisabled()
 await packs.fill('2')
 await expect(packs).not.toHaveAttribute('aria-invalid','true')
 await expect(page.getByRole('button',{name:'Review selection',exact:true})).toBeEnabled()
 await expect(page.locator('.hub-rx-location-body')).toContainText(terminal.address_en)
 await page.screenshot({path:'test-results/hub-prescription-selected-390.png',fullPage:true})
 const reviewButton=page.getByRole('button',{name:'Review selection',exact:true})
 await reviewButton.focus();await reviewButton.press('Enter')
 const dialog=page.getByRole('dialog',{name:'Review selection',exact:true})
 await expect(dialog).toBeVisible()
 await expect(dialog.getByText('20.00 EGP',{exact:true})).toBeVisible()
 await expect(dialog.getByText(terminal.address_en,{exact:true})).toBeVisible()
 expect(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth+1)).toBe(true)
 await dialog.evaluate(element=>Promise.all(element.getAnimations({subtree:true})
  .filter(animation=>animation.effect?.getTiming().iterations!==Infinity)
  .map(animation=>animation.finished.catch(()=>undefined))))
 await page.screenshot({path:'test-results/hub-prescription-review-390.png'})
 await page.keyboard.press('Escape')
 await expect(dialog).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Review selection',exact:true})).toBeFocused()
 expect(state.checkoutBodies).toHaveLength(0)

})

test('uncertain checkout locks the polished selection and retries the original request',async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.loseCheckout=true
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await selectKiosk(page,terminal.serial_number)
 const packs=page.locator('.hub-rx-medicines article').first().getByLabel('Packs to buy',{exact:true})
 await packs.fill('2')
 await page.getByRole('button',{name:'Review selection',exact:true}).click()
 await page.getByRole('button',{name:'Pay with Kashier',exact:true}).click()
 await expect(page.getByRole('dialog').getByRole('alert')).toContainText('could not be confirmed')
 await expect(packs).toBeDisabled()
 await expect(page.getByRole('button',{name:'Select Kiosk · Example Kiosk',exact:true})).toBeDisabled()
 await page.keyboard.press('Escape')
 await expect(page.getByRole('dialog')).toBeVisible()
 await page.getByRole('button',{name:'Check / retry this checkout',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Hosted test payment'})).toBeVisible()
 expect(state.checkoutBodies).toHaveLength(2)
 expect(state.checkoutBodies[1]).toEqual(state.checkoutBodies[0])
})

test('previous prescription keeps instructions readable without purchase controls',async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.rxStatus='REVOKED'
 await page.setViewportSize({width:390,height:844})
 await page.goto('http://localhost:5174/prescriptions')
 await expect(page.getByRole('button',{name:'Refresh',exact:true}).locator('svg.hub-rx-icon')).toBeVisible()
 await page.getByRole('tab',{name:/Previous/}).click()
 await page.getByRole('link',{name:/Fictional Doctor/}).click()
 await expect(page.getByText('Revoked',{exact:true})).toBeVisible()
 await expect(page.locator('.hub-rx-detail-heading .sd-droop')).toBeVisible()
 await page.emulateMedia({reducedMotion:'reduce'})
 await expect(page.locator('.hub-rx-detail-heading .sd-frown')).toHaveCSS('opacity','1')
 await expect(page.getByText('Fictional instructions only',{exact:true})).toBeVisible()
 await expect(page.getByRole('button',{name:'Select Kiosk · Example Kiosk',exact:true})).toHaveCount(0)
 await expect(page.getByLabel('Include medicine',{exact:true})).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Review selection',exact:true})).toHaveCount(0)
 expect(state.checkoutBodies).toHaveLength(0)
})

test('changing Kiosks does not label the previous stock as current',async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 const picker=page.getByRole('button',{name:'Select Kiosk · Example Kiosk',exact:true})
 await selectKiosk(page,terminal.serial_number)
 const first=page.locator('.hub-rx-medicines article').first()
 await expect(first.getByText('3 packs available at this Kiosk',{exact:true})).toBeVisible()
 state.holdDetail=true
 try{
  await selectKiosk(page,'RX-TEST-002')
  await expect.poll(()=>Boolean(state.releaseDetail)).toBe(true)
  await expect(first.locator('.hub-rx-stock')).toHaveClass(/is-updating/)
  expect(await first.locator('.hub-rx-stock').textContent()).not.toContain('3 packs available')
  await expect(first.getByLabel('Include medicine',{exact:true})).toBeDisabled()
 }finally{state.holdDetail=false;state.releaseDetail?.()}
 await expect(first.getByText(/1 packs? available at this Kiosk/)).toBeVisible()
})

test('reduced-motion Arabic layout works at 320px with optional details and selection',async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.emulateMedia({reducedMotion:'reduce'})
 await page.setViewportSize({width:320,height:700})
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await selectKiosk(page,terminal.serial_number)
 await page.locator('.hub-rx-medicines article').first().getByLabel('Packs to buy',{exact:true}).fill('1')
 await page.getByRole('button',{name:'العربية',exact:true}).click()
 await expect(page.locator('html')).toHaveAttribute('dir','rtl')
 await expect(page.getByText('تعليمات تجريبية فقط',{exact:true})).toBeVisible()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
 const running=await page.locator('.hub-prescriptions').evaluate(element=>element.getAnimations({subtree:true}).filter(animation=>animation.playState==='running').length)
 expect(running).toBe(0)
 const amountLines=await page.locator('.hub-rx-checkout strong bdi').evaluate(element=>{
  const range=document.createRange();range.selectNodeContents(element)
  return [...range.getClientRects()].filter(rect=>rect.height>0).map(rect=>Math.round(rect.top))
 })
 expect(new Set(amountLines).size).toBe(1)
 await page.screenshot({path:'test-results/hub-prescription-ar-320.png',fullPage:true})
})

 test('all eligible packs default included and explicit exclusions survive Kiosk changes',async({context,page})=>{
  const state=await fixture(context);state.claimed=true
  await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
  await selectKiosk(page,terminal.serial_number)
  const first=page.locator('.hub-rx-medicines article').first()
  await expect(first.getByLabel('Include medicine',{exact:true})).toBeChecked()
  await expect(first.getByLabel('Packs to buy',{exact:true})).toHaveValue('3')
  await expect(page.locator('.hub-rx-medicines article').last().getByLabel('Include medicine',{exact:true})).not.toBeChecked()
  await expect(page.getByRole('link',{name:/Google Maps/})).toHaveAttribute('href',/query=30.0444%2C31.2357/)
  await expect(page.locator('.hub-rx-map-pin')).toBeVisible()
  await first.getByLabel('Include medicine',{exact:true}).uncheck()
  await selectKiosk(page,'RX-TEST-002')
  await expect(first.getByLabel('Include medicine',{exact:true})).not.toBeChecked()
  await expect(page.locator('.hub-rx-checkout')).toHaveCount(0)
 })

test('Kiosk cards classify full, partial and empty prescription stock',async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.coverageAll=true
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 const cards=page.locator('.hub-rx-location-card')
 await expect(cards.nth(0).getByText('All medicines available',{exact:true})).toBeVisible()
 await expect(cards.nth(1).getByText('Some medicines available',{exact:true})).toBeVisible()
 await expect(cards.nth(2).getByText('No medicines available at this kiosk at the moment',{exact:false})).toBeVisible()
 await expect(cards.nth(2).getByRole('button',{name:'Select Kiosk · Empty Kiosk',exact:true})).toBeDisabled()
 await expect(cards.nth(2)).toHaveClass(/has-no-medicines/)
 await expect(page.locator('.hub-rx-balance-details')).toHaveCount(0)
 await page.screenshot({path:'test-results/hub-rx-coverage.png',fullPage:true})
})

test('all unavailable Kiosks notify once and offer a nearby pharmacy alternative',async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.allNone=true
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 const notice=page.getByRole('dialog',{name:'No Kiosks available for this prescription',exact:true})
 await expect(notice).toBeVisible()
 await expect(notice).toContainText('nearby standard pharmacy')
 await notice.getByRole('button',{name:'OK',exact:true}).click()
 await expect(notice).toHaveCount(0)
 await page.getByRole('button',{name:'العربية',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 await expect(page.locator('.hub-rx-location-actions button:enabled')).toHaveCount(0)
})

test('recenter restores only the requested Kiosk map and preserves selection',async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await selectKiosk(page,terminal.serial_number)
 const card=page.locator('.hub-rx-location-card').first()
 await expect(card.locator('.hub-rx-map-pin')).toBeVisible()
 await card.locator('.leaflet-control-zoom-out').click()
 await card.getByRole('button',{name:'Recenter on Example Kiosk',exact:true}).click()
 await expect(card.locator('.hub-rx-map-pin')).toBeVisible()
 await expect(card.getByRole('button',{name:'Select Kiosk · Example Kiosk',exact:true})).toHaveAttribute('aria-pressed','true')
 await expect(page.locator('.hub-rx-medicines article').first().getByLabel('Packs to buy',{exact:true})).toHaveValue('3')
})


test('nearest offer expires without location access, and No also dismisses',async({context,page})=>{
 await page.clock.install()
 const state=await fixture(context);state.claimed=true
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await expect(page.getByText('Want us to find a kiosk for you?',{exact:true})).toBeVisible()
 await page.clock.fastForward(16100)
 await expect(page.locator('.hub-rx-nearest')).toHaveCount(0)
 await page.reload()
 await page.getByRole('button',{name:'No',exact:true}).click()
 await expect(page.locator('.hub-rx-nearest')).toHaveCount(0)
})
test('nearest chooses full-stock kiosk using one fleet request and preserves explicit selection',async({context,page})=>{
 await context.grantPermissions(['geolocation']);await context.setGeolocation({latitude:30.04,longitude:31.23})
 const state=await fixture(context);state.claimed=true;state.coverageAll=true
 const reads:string[]=[];page.on('request',request=>{if(request.url().includes('/prescriptions/'))reads.push(request.url())})
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await expect(page.locator('.hub-rx-coverage.is-all')).toBeVisible()
 await page.getByRole('button',{name:'Yes',exact:true}).click()
 await expect(page.locator('.hub-rx-nearest')).toContainText('Your nearest kiosk with all your medicines is Example Kiosk')
 await expect(page.locator('.hub-rx-location-actions button[aria-pressed=true]')).toHaveCount(0)
 expect(reads.filter(url=>url.includes('/coverage/'))).toHaveLength(1)
 expect(reads.filter(url=>url.includes('?terminal='))).toHaveLength(0)
 await page.screenshot({path:'test-results/hub-nearest-found.png',fullPage:true})
 await page.getByRole('button',{name:'Select this kiosk',exact:true}).click()
 await expect(page.locator('.hub-rx-nearest')).toHaveCount(0)
 await expect(page.locator('.hub-rx-location-actions button[aria-pressed=true]')).toHaveCount(1)
})
test('partial stock explains outcome without asking location',async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await expect(page.locator('.hub-rx-coverage.is-some').first()).toBeVisible()
 await page.getByRole('button',{name:'Yes',exact:true}).click()
 await expect(page.locator('.hub-rx-nearest')).toContainText('No single kiosk can fill your whole prescription')
 await expect(page.getByRole('button',{name:'Select Kiosk · Example Kiosk',exact:true})).toBeEnabled()
})


test('denied location is an error rather than no stock',async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.coverageAll=true
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(_success:unknown,error:(value:{code:number})=>void)=>error({code:1})}}))
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await expect(page.locator('.hub-rx-coverage.is-all')).toBeVisible()
 await page.getByRole('button',{name:'Yes',exact:true}).click()
 await expect(page.locator('.hub-rx-nearest')).toContainText('Location permission was denied')
 await expect(page.getByRole('button',{name:'Try again',exact:true})).toBeVisible()
})
test('cancel discards a late geolocation result',async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.coverageAll=true
 await page.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:(success:(position:unknown)=>void)=>{(window as unknown as {finishLocation:()=>void}).finishLocation=()=>success({coords:{latitude:30,longitude:31}})}}}))
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await expect(page.locator('.hub-rx-coverage.is-all')).toBeVisible()
 await page.getByRole('button',{name:'Yes',exact:true}).click()
 await expect(page.locator('.hub-rx-nearest')).toContainText('Finding your nearest kiosk')
 await page.getByRole('button',{name:'Cancel',exact:true}).click()
 await page.evaluate(()=>(window as unknown as {finishLocation:()=>void}).finishLocation())
 await expect(page.locator('.hub-rx-nearest')).toHaveCount(0)
 await expect(page.locator('.hub-rx-location-actions button[aria-pressed=true]')).toHaveCount(0)
})


for(const language of ['en','ar'])test(`nearest notification fits ${language} phone and purple pin loads`,async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.coverageAll=true
 await page.setViewportSize({width:390,height:844})
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 if(language==='ar'){await page.getByRole('button',{name:'No',exact:true}).click();await page.getByRole('button',{name:'العربية',exact:true}).click();await page.reload()}
 const notice=page.locator('.hub-rx-nearest')
 await expect(notice).toHaveAttribute('dir',language==='ar'?'rtl':'ltr')
 const bounds=await notice.boundingBox();expect(bounds!.x).toBeGreaterThanOrEqual(0);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(390)
 await page.locator('.hub-rx-map-pin').first().scrollIntoViewIfNeeded()
 if(process.env.E2E_REAL_MAP==='true')await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible({timeout:20000})
 await page.screenshot({path:`test-results/hub-nearest-${language}-phone.png`,fullPage:true})
})


test('coverage failure can retry and never becomes a false no-stock result',async({context,page})=>{
 await context.grantPermissions(['geolocation']);await context.setGeolocation({latitude:30,longitude:31})
 const state=await fixture(context);state.claimed=true;state.coverageAll=true
 let calls=0
 await page.route(`**/api/v1/hub/prescriptions/${rxId}/coverage/`,route=>{
  calls++;return calls===1?route.fulfill({status:503,json:{detail:'Unavailable'}}):route.fulfill({json:[{serial_number:terminal.serial_number,coverage:'all'},{serial_number:'RX-TEST-002',coverage:'some'},{serial_number:'RX-TEST-003',coverage:'none'}]})
 })
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await expect(page.locator('.hub-rx-coverage.is-unknown').first()).toBeVisible()
 await page.getByRole('button',{name:'Yes',exact:true}).click()
 await expect(page.locator('.hub-rx-nearest')).toContainText('could not confirm')
 await page.getByRole('button',{name:'Try again',exact:true}).click()
 await expect(page.locator('.hub-rx-nearest')).toContainText('Your nearest kiosk with all your medicines is Example Kiosk')
 expect(calls).toBe(2)
})
test('missing full-stock kiosk coordinates prevent a definitive recommendation',async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.coverageAll=true
 await page.route('**/api/v1/hub/orders/terminals/',route=>route.fulfill({json:[{...terminal,latitude:null,longitude:null}]}))
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await expect(page.locator('.hub-rx-coverage.is-all')).toBeVisible()
 await page.getByRole('button',{name:'Yes',exact:true}).click()
 await expect(page.locator('.hub-rx-nearest')).toContainText('could not confirm')
 await expect(page.getByRole('button',{name:'Select this kiosk',exact:true})).toHaveCount(0)
})


test('paid complete supply shows collection next step without false stock shortage',async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.paid=true;state.supply='held';state.allNone=true
 await page.goto('http://localhost:5174/prescriptions')
 await expect(page.locator('.hub-rx-card .hub-rx-status')).toHaveText('Paid · Awaiting collection')
 await page.getByRole('link',{name:/Fictional Doctor/}).click()
 await expect(page.getByRole('link',{name:'View order & pickup QR',exact:true})).toBeVisible()
 await expect(page.locator('.hub-rx-order-progress')).toContainText('Example Kiosk')
 await expect(page.getByRole('link',{name:'View order & pickup QR',exact:true})).toHaveCSS('color','rgb(255, 255, 255)')
 await expect(page.locator('.hub-rx-locations')).toHaveCount(0)
 await expect(page.locator('.hub-rx-nearest')).toHaveCount(0)
 await expect(page.getByRole('dialog')).toHaveCount(0)
 await expect(page.locator('.hub-rx-choice')).toHaveCount(0)
 await page.screenshot({path:'test-results/hub-paid-prescription.png',fullPage:true})
 await page.getByRole('link',{name:'View order & pickup QR',exact:true}).click()
 await expect(page.getByRole('button',{name:'Show pickup code',exact:true})).toBeVisible()
})
test('partly ordered prescription keeps collection visible and shops only remaining medicine',async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.paid=true;state.supply='partial'
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await expect(page.getByRole('link',{name:'View order & pickup QR',exact:true})).toBeVisible()
 await expect(page.locator('.hub-rx-locations')).toBeVisible()
 await expect(page.locator('.hub-rx-medicines article').first().locator('.hub-rx-choice')).toHaveCount(0)
 await expect(page.locator('.hub-rx-medicines article').last().locator('.hub-rx-choice')).toBeVisible()
})
test('fully collected prescription is Previous and remains readable',async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.paid=true;state.supply='collected';state.status='COMPLETED';state.rxStatus='FULFILLED'
 await page.goto('http://localhost:5174/prescriptions')
 await expect(page.locator('.hub-rx-card')).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Refresh',exact:true}).locator('svg.hub-rx-icon')).toBeVisible()
 await page.getByRole('tab',{name:/Previous/}).click()
 await page.getByRole('link',{name:/Fictional Doctor/}).click()
 await expect(page.locator('.hub-rx-order-progress')).toHaveCount(0)
 await expect(page.locator('.hub-rx-locations')).toHaveCount(0)
 await expect(page.getByText('Fictional instructions only',{exact:true})).toBeVisible()
})
