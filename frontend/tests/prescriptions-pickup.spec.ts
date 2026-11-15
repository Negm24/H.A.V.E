import {expect,test,type BrowserContext} from '@playwright/test'

const rxId='11111111-2222-4333-8444-555555555555'
const orderId='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const code='HAVE-PICKUP:'+'a'.repeat(43)
const customer={id:'HAV-C876-000000000024',account_type:'CUSTOMER',first_name:'Fictional',last_name:'Patient',phone_number:'+201099998876',email:'patient@example.test',date_of_birth:'24-01-2005',phone_verified_at:'2026-10-10T00:00:00Z'}
const terminal={serial_number:'RX-TEST-001',display_name:'Example Kiosk',address_en:'Example Cairo address',address_ar:'عنوان تجريبي',status:'ONLINE',is_disabled:false}

async function fixture(context:BrowserContext){
 const state={claimed:false,paid:false,status:'PENDING',rxStatus:'ACTIVE',scanned:false,dispenses:0,loseConfirm:false,loseCheckout:false,holdDetail:false,releaseDetail:null as (()=>void)|null,checkoutBodies:[] as Record<string,unknown>[]}
 const lines=[{id:1,product_id:10,name_en:'Fictional prescribed tablets',strength:'100 mg',dosage_form:'Tablets',pack_description:'10 tablets',instructions:'Fictional instructions only',instructions_ar:'تعليمات تجريبية فقط',authorized_packs:3,dispensed_packs:0,held_packs:0,available_packs:3,total_remaining_packs:6,refills_remaining:1,supply_number:1,stock_quantity:3,purchase_limit:3,price:'10.00',image_url:null,unavailable_reason:null},
 {id:2,product_id:11,name_en:'Fictional optional medicine',strength:'5 mg',dosage_form:'Tablets',pack_description:'5 tablets',instructions:'Other fictional instructions',authorized_packs:1,dispensed_packs:0,held_packs:0,available_packs:1,total_remaining_packs:1,refills_remaining:0,supply_number:1,stock_quantity:0,purchase_limit:0,price:'5.00',image_url:null,unavailable_reason:'OUT_OF_STOCK'}]
 const rx=()=>({id:rxId,reference:'HAVE-RX-FICTIONAL',status:state.rxStatus,issued_at:'2026-11-14T12:00:00Z',expires_at:'2028-01-01T12:00:00Z',claimed_at:'2026-11-15T00:00:00Z',doctor:{first_name:'Fictional',last_name:'Doctor',name_ar:'طبيب تجريبي'},clinic:{name:'Example Clinic',name_ar:'عيادة تجريبية'},patient:{first_name:'Fictional',last_name:'Patient',date_of_birth:'2005-01-24'},lines,orders:state.paid?[orderId]:[]})
 const order=()=>({id:orderId,order_number:'HAVE-TEST-EXAMPLE',status:state.status,channel:'HUB',collection_required:true,cart_preserved:false,payment_state:state.paid?'PAID':'AWAITING_PAYMENT',can_resume:false,customer_id:customer.id,terminal,currency:'EGP',subtotal:'20.00',total:'20.00',customer_payable_amount:'20.00',total_paid:state.paid?'20.00':'0.00',total_refunded:'0.00',email_receipt_to:customer.email,language:'en',print_requested:false,created_at:new Date().toISOString(),expires_at:new Date(Date.now()+900000).toISOString(),paid_at:state.paid?new Date().toISOString():null,collection_deadline:new Date(Date.now()+86400000).toISOString(),completed_at:null,cancellation_reason:'',items:[{id:1,product_id:10,name_en:lines[0]!.name_en,name_ar:'دواء تجريبي',pack_description:'10 tablets',unit_price:'10.00',quantity_requested:2,quantity_dispensed:state.dispenses?2:0,line_total:'20.00',dispense_status:state.dispenses?'SUCCEEDED':'PENDING'}],receipt:null,simulated:true,can_collect:false,payment_status:state.paid?'SUCCEEDED':'PENDING',refund_status:null})
 await context.route('https://payments.kashier.io/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Hosted test payment</h1>'}))
 await context.route('**/api/v1/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname
  let response:unknown={},status=200
  if(path.endsWith('/csrf/'))response={csrf_token:'fictional-csrf'}
  else if(path.endsWith('/hub/refresh/'))response={access_token:'fictional-access',token_type:'Bearer',expires_in:900,customer}
  else if(path.endsWith('/hub/me/'))response=customer
  else if(path.endsWith('/orders/summary/'))response={awaiting_collection_count:state.paid?1:0,at_terminal_count:0,elsewhere_count:0,awaiting_payment_count:0,collection_terminals:[]}
  else if(path.endsWith('/orders/terminals/'))response=[terminal,{...terminal,serial_number:'RX-TEST-002',display_name:'Alternative Example Kiosk'}]
  else if(path==='/api/v1/hub/prescriptions/')response={prescriptions:state.claimed?[rx()]:[],unclaimed:state.claimed?[]:[{id:rxId,reference:'HAVE-RX-FICTIONAL',issued_at:'2026-11-14T12:00:00Z',expires_at:'2028-01-01T12:00:00Z'}]}
  else if(path.endsWith('/claim/')){state.claimed=true;response=rx()}
  else if(path===`/api/v1/hub/prescriptions/${rxId}/`){
   if(state.holdDetail)await new Promise<void>(resolve=>{state.releaseDetail=resolve})
   const detail=rx()
   if(new URL(req.url()).searchParams.get('terminal')==='RX-TEST-002')detail.lines=detail.lines.map(line=>line.id===1?{...line,stock_quantity:1,purchase_limit:1}:line)
   response=detail
  }
  else if(path==='/api/v1/hub/prescriptions/checkout/'){state.checkoutBodies.push(req.postDataJSON());if(state.loseCheckout){state.loseCheckout=false;await route.abort();return}response={order:order(),checkout_url:'https://payments.kashier.io/session/fictional?mode=test'}}
  else if(path.endsWith('/pickup-pass/'))response={code,expires_at:new Date(Date.now()+180000).toISOString(),order_id:orderId}
  else if(path===`/api/v1/hub/orders/${orderId}/`)response=order()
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
 return state
}

test('claim, choose fewer packs, skip unavailable medicine and pay through existing checkout',async({context,page})=>{
 const state=await fixture(context)
 await page.goto('http://localhost:5174/prescriptions')
 await expect(page.getByText('Fictional prescribed tablets')).toHaveCount(0)
 await page.getByRole('button',{name:'Claim prescription',exact:true}).click()
 await page.getByRole('dialog').getByRole('button',{name:'Claim prescription',exact:true}).click()
 await page.getByRole('link',{name:/Fictional Doctor/}).click()
 await page.getByLabel('Choose a collection Kiosk',{exact:true}).selectOption(terminal.serial_number)
 const first=page.locator('.hub-rx-medicines article').first()
 await first.getByLabel('Include medicine',{exact:true}).check()
 await first.getByLabel('Packs to buy',{exact:true}).fill('2')
 await expect(page.locator('.hub-rx-medicines article').last().getByLabel('Include medicine',{exact:true})).toBeDisabled()
 await page.getByRole('button',{name:'Review selection',exact:true}).click()
 await page.getByRole('button',{name:'Pay with Kashier',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Hosted test payment'})).toBeVisible()
 expect(state.checkoutBodies[0]).toMatchObject({terminal_serial:terminal.serial_number,lines:[{line_id:1,quantity:2}]})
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

for(const width of [390,820,1440])test(`prescription detail fits ${width}px`,async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.setViewportSize({width,height:900});await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await expect(page.getByRole('heading',{name:'Fictional Patient',exact:true})).toBeVisible()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
 await page.screenshot({path:`test-results/hub-prescription-${width}.png`,fullPage:true})
})

test('Arabic prescription detail remains readable on a phone and preserves the selected packs',async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.setViewportSize({width:390,height:844})
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await page.getByLabel('Choose a collection Kiosk',{exact:true}).selectOption(terminal.serial_number)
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
 await expect(page.getByRole('link',{name:/Fictional Doctor/})).toBeVisible()
 await current.focus();await page.keyboard.press('ArrowRight')
 await expect(previous).toBeFocused()
 await expect(previous).toHaveAttribute('aria-selected','true')
 await expect(page.getByRole('link',{name:/Fictional Doctor/})).toHaveCount(0)
 await page.keyboard.press('Home')
 await expect(current).toBeFocused()
 await expect(page.getByRole('link',{name:/Fictional Doctor/})).toBeVisible()
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
 await page.screenshot({path:'test-results/hub-prescriptions-list-390.png',fullPage:true})
 await page.setViewportSize({width:1440,height:1000})
 await page.screenshot({path:'test-results/hub-prescriptions-list-1440.png',fullPage:true})
})

test('phone purchase separates pack details, explains limits and keeps review reachable',async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.setViewportSize({width:390,height:844})
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 const first=page.locator('.hub-rx-medicines article').first()
 const balances=first.locator('details')
 await expect(balances).not.toHaveAttribute('open','')
 await first.getByText('Pack & refill details',{exact:true}).click()
 await expect(first.getByText('Packs collected',{exact:true})).toBeVisible()
 await first.getByText('Pack & refill details',{exact:true}).click()
 await expect(first.getByLabel('Include medicine',{exact:true})).toBeDisabled()
 await page.getByLabel('Choose a collection Kiosk',{exact:true}).selectOption(terminal.serial_number)
 await first.getByLabel('Include medicine',{exact:true}).check()
 await expect(first).toHaveAttribute('data-selected','true')
 const packs=first.getByLabel('Packs to buy',{exact:true})
 await packs.fill('4')
 await expect(packs).toHaveAttribute('aria-invalid','true')
 await expect(page.getByRole('button',{name:'Review selection',exact:true})).toBeDisabled()
 await packs.fill('2')
 await expect(packs).not.toHaveAttribute('aria-invalid','true')
 await expect(page.getByRole('button',{name:'Review selection',exact:true})).toBeEnabled()
 await expect(page.locator('.hub-rx-destination')).toContainText(terminal.address_en)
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
 await page.getByLabel('Choose a collection Kiosk',{exact:true}).selectOption('')
 await expect(page.locator('.hub-rx-steps [aria-current=step]')).toHaveText('1Choose Kiosk')
 await expect(page.locator('.hub-rx-checkout')).toHaveCount(0)
})

test('uncertain checkout locks the polished selection and retries the original request',async({context,page})=>{
 const state=await fixture(context);state.claimed=true;state.loseCheckout=true
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 await page.getByLabel('Choose a collection Kiosk',{exact:true}).selectOption(terminal.serial_number)
 const packs=page.locator('.hub-rx-medicines article').first().getByLabel('Packs to buy',{exact:true})
 await packs.fill('2')
 await page.getByRole('button',{name:'Review selection',exact:true}).click()
 await page.getByRole('button',{name:'Pay with Kashier',exact:true}).click()
 await expect(page.getByRole('dialog').getByRole('alert')).toContainText('could not be confirmed')
 await expect(packs).toBeDisabled()
 await expect(page.getByLabel('Choose a collection Kiosk',{exact:true})).toBeDisabled()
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
 await page.getByRole('tab',{name:/Previous/}).click()
 await page.getByRole('link',{name:/Fictional Doctor/}).click()
 await expect(page.getByText('Revoked',{exact:true})).toBeVisible()
 await expect(page.getByText('Fictional instructions only',{exact:true})).toBeVisible()
 await expect(page.getByLabel('Choose a collection Kiosk',{exact:true})).toHaveCount(0)
 await expect(page.getByLabel('Include medicine',{exact:true})).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Review selection',exact:true})).toHaveCount(0)
 expect(state.checkoutBodies).toHaveLength(0)
})

test('changing Kiosks does not label the previous stock as current',async({context,page})=>{
 const state=await fixture(context);state.claimed=true
 await page.goto(`http://localhost:5174/prescriptions/${rxId}`)
 const picker=page.getByLabel('Choose a collection Kiosk',{exact:true})
 await picker.selectOption(terminal.serial_number)
 const first=page.locator('.hub-rx-medicines article').first()
 await expect(first.getByText('3 packs available at this Kiosk',{exact:true})).toBeVisible()
 state.holdDetail=true
 try{
  await picker.selectOption('RX-TEST-002')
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
 await page.getByLabel('Choose a collection Kiosk',{exact:true}).selectOption(terminal.serial_number)
 await page.locator('.hub-rx-medicines article').first().getByLabel('Packs to buy',{exact:true}).fill('1')
 await page.getByRole('button',{name:'العربية',exact:true}).click()
 await expect(page.locator('html')).toHaveAttribute('dir','rtl')
 await page.getByText('تفاصيل العبوات وإعادة الصرف',{exact:true}).first().click()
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
