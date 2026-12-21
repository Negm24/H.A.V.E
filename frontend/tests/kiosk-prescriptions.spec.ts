
import { test, expect, type Page } from '@playwright/test'
const id = '11111111-2222-4333-8444-555555555555'
const customer = {id:'HAV-C876-000000000024',account_type:'CUSTOMER',first_name:'Fictional',last_name:'Patient',phone_number:'+201099998876',email:'patient@example.test',date_of_birth:'24-01-2005',phone_verified_at:'2026-10-10T00:00:00Z'}
async function setup(page: Page, arabic = false, supply: 'new' | 'paid' | 'partial' = 'new') {
  const state = {claimed:false, fail:false, bodies:[] as Record<string,unknown>[]}
  const line = {id:1,product_id:10,name_en:'Fictional prescribed tablets',strength:'100 mg',dosage_form:'Tablets',pack_description:'10 tablets',instructions:'Fictional instructions only',instructions_ar:'تعليمات تجريبية فقط',authorized_packs:3,dispensed_packs:0,held_packs:0,available_packs:3,total_remaining_packs:3,refills_remaining:0,supply_number:1,stock_quantity:2,purchase_limit:2,price:'10.00',image_url:null,unavailable_reason:null}
  const rx = {id,reference:'HAVE-RX-FICTIONAL',status:'ACTIVE',issued_at:'2026-11-14T12:00:00Z',expires_at:'2028-01-01T12:00:00Z',doctor:{first_name:'Fictional',last_name:'Doctor',name_ar:'طبيب تجريبي'},clinic:{name:'Example Clinic',name_ar:'عيادة تجريبية'},patient:customer,lines:[line,{...line,id:2,product_id:11,name_en:'Fictional unavailable medicine',stock_quantity:0,purchase_limit:0,unavailable_reason:'OUT_OF_STOCK'}],orders:[],order_summaries:[]}

  if (supply !== 'new') {
    rx.lines.forEach((item,index) => Object.assign(item, {
      held_packs: supply === 'paid' || index === 0 ? 3 : 0,
      available_packs: supply === 'paid' || index === 0 ? 0 : 3,
      purchase_limit: supply === 'paid' || index === 0 ? 0 : 2,
      unavailable_reason: supply === 'paid' || index === 0 ? 'ALLOWANCE_HELD' : null,
    }))
    Object.assign(rx, {order_summaries:[{id:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',order_number:'HAVE-PAID-EXAMPLE',
      status:'PENDING',paid_at:new Date().toISOString(),collection_deadline:new Date(Date.now()+86400000).toISOString(),
      kiosk_name:'Example Kiosk',at_this_terminal:true,collection_required:true}]})
  }
  await page.route('**/api/v1/**',async route => {
    const request=route.request(), path=new URL(request.url()).pathname
    let body:unknown={session_id:'test',idle_expires_in:240},status=200
    if(path.endsWith('/availability/') || path.endsWith('/heartbeat/'))body={available:true,maintenance:false,is_disabled:false}
    else if(path.endsWith('/sessions/'))body={session_id:'test',session_token:'guest',idle_expires_in:240}
    else if(path.endsWith('/terminal/login/'))body={session_id:'test',session_token:'customer',customer,idle_expires_in:240}
    else if(path.endsWith('/me/'))body=customer
    else if(path.endsWith('/summary/'))body={awaiting_collection_count:0,awaiting_payment_count:0,collection_terminals:[]}
    else if(path.includes('/catalogue/'))body=[]
    else if(path.endsWith('/cart/'))body={items:[],version:'empty',total:'0.00',total_quantity:0}
    else if(path.endsWith('/claim/')){state.claimed=true;status=204}
    else if(path.endsWith('/prescriptions/history/')){ const view=new URL(request.url()).searchParams.get('view'); body={prescriptions:state.claimed&&view==='current'?[rx]:[],unclaimed:!state.claimed&&view==='unclaimed'?[{id,reference:rx.reference,issued_at:rx.issued_at}]:[],next:null}}
    else if(path.endsWith('/checkout/')){state.bodies.push(request.postDataJSON());status=503;body={detail:'Provider unavailable'}}
    else if(path.includes('/prescriptions/'+id+'/'))body=rx
    else if(path.endsWith('/end/'))status=204
    await route.fulfill({status,contentType:'application/json',body:status===204?'':JSON.stringify(body)})
  })
  await page.setViewportSize({width:1024,height:600})
  await page.goto('http://localhost:5173')
  await page.getByRole('button',{name:/Touch to start/}).click()
  await page.getByRole('button',{name:arabic?/العربية/:/Continue in English/}).click()
  await page.getByRole('button',{name:arabic?/الدخول بالرمز الشخصي/:/Sign in with PIN/}).click()
  // Input names follow the existing account translation.
  await page.locator('input[type=tel]').fill('01099998876')
  await page.getByRole('button',{name:arabic?/إدخال الرمز/:/Enter PIN/,exact:false}).click()
  await page.locator('input').first().fill('4826')
  await page.getByRole('button',{name:arabic?'وصفاتي الطبية':'My prescriptions',exact:true}).click()
  await page.getByRole('button',{name:arabic?'غير مرتبطة':'Unclaimed',exact:true}).click()
  await page.getByRole('button',{name:arabic?'ربط الوصفة':'Claim prescription',exact:true}).click()
  await page.getByRole('button',{name:arabic?'تأكيد الربط':'Confirm claim',exact:true}).click()
  await expect(page.locator('.trx-medicine')).toHaveCount(2)
  return state
}
for(const arabic of [false,true])test('Terminal claim and touch selection fit '+(arabic?'Arabic':'English'), async({page})=>{
  await setup(page,arabic)
  await expect(page.locator('.trx-stepper output')).toHaveText('2')
  await expect(page.locator('.trx-total')).toContainText('20.00')
  await page.locator('.trx-stepper button').first().click()
  await expect(page.locator('.trx-total')).toContainText('10.00')
  const fits=()=>page.locator('.terminal-content').evaluate(element=>element.scrollHeight<=element.clientHeight)
  expect(await fits()).toBe(true)
  await page.locator('.trx').evaluate(async element => { await Promise.all(element.getAnimations({subtree:true}).map(animation => animation.finished.catch(() => {}))) })
  await page.screenshot({path:'test-results/terminal-rx-selection-'+(arabic?'ar':'en')+'.png'})
  await page.getByRole('button',{name:arabic?'مراجعة الاختيارات':'Review selection',exact:true}).click()
  await expect(page.locator('.trx-receipt fieldset')).toBeVisible()
  expect(await fits()).toBe(true)
  await expect(page.locator('.trx-summary .have-button--primary')).toBeInViewport({ratio:1})
  await page.locator('.trx').evaluate(async element => { await Promise.all(element.getAnimations({subtree:true}).map(animation => animation.finished.catch(() => {}))) })
  await page.screenshot({path:'test-results/terminal-rx-review-'+(arabic?'ar':'en')+'.png'})
  await page.getByRole('button',{name:arabic?'العودة للأدوية':'Back to medicines',exact:true}).click()
  await expect(page.locator('.trx-stepper output')).toHaveText('1')
})
test('uncertain retry uses same identifier and private screen clears',async({page})=>{
  await page.clock.install()
  const state=await setup(page)
  await page.getByRole('button',{name:'Review selection',exact:true}).click()
  await page.getByRole('button',{name:'Pay 20.00 EGP',exact:true}).click()
  await expect(page.getByRole('alert')).toContainText('same purchase')
  await page.getByRole('button',{name:'Pay 20.00 EGP',exact:true}).click()
  expect(state.bodies).toHaveLength(2)
  expect(state.bodies[1]).toEqual(state.bodies[0])
  await page.clock.fastForward(61000)
  await expect(page.getByRole('button',{name:/Touch to start/})).toBeVisible()
  expect(await page.locator('.trx').count()).toBe(0)
})

test('paid complete supply shows read-only packs and collection without a zero selection',async({page})=>{
 await setup(page,false,'paid')
 await expect(page.getByRole('button',{name:'Collect order',exact:true})).toBeVisible()
 await expect(page.locator('.trx-summary')).toHaveCount(0)
 await expect(page.locator('.trx-medicine input[type=checkbox]')).toHaveCount(0)
 await expect(page.locator('.trx-medicine-bottom')).toHaveCount(0)
 await expect(page.locator('.trx-held-count')).toHaveCount(2)
 await expect(page.getByText('No medicines from this prescription can be purchased at this kiosk right now.',{exact:true})).toHaveCount(0)
})
test('partial paid supply permits selection only on remaining medicine',async({page})=>{
 await setup(page,false,'partial')
 await expect(page.getByRole('button',{name:'Collect order',exact:true})).toBeVisible()
 await expect(page.locator('.trx-medicine input[type=checkbox]')).toHaveCount(1)
 await expect(page.locator('.trx-held-count')).toHaveCount(1)
 await expect(page.locator('.trx-summary')).toBeVisible()
 await expect(page.locator('.trx-total')).toContainText('20.00')
})
