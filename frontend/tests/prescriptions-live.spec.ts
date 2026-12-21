import {expect,test} from '@playwright/test'
import {readFileSync} from 'node:fs'

test('real Hub claim and checkout connect to idle Kiosk pickup in an isolated database',async({browser})=>{
 test.skip(process.env.PRESCRIPTION_BROWSER_LIVE !== 'true','Requires the opt-in isolated Django LiveServer fixture')
 test.setTimeout(90000)
 const fixture=JSON.parse(readFileSync('/tmp/prescription-browser-ready.json','utf8')) as {origin:string;rx_id:string;serial:string;device_key:string;phone:string;pin:string}
 const context=await browser.newContext()
 let pickupCode=''
 await context.route('**/api/v1/**',async route=>{
  const request=route.request()
  const url=new URL(request.url())
  const headers={...request.headers(),host:url.host}
  if(url.port==='5173')Object.assign(headers,{'x-terminal-serial':fixture.serial,'x-terminal-key':fixture.device_key})
  const response=await route.fetch({url:fixture.origin+url.pathname+url.search,headers})
  if(url.pathname.endsWith('/pickup-pass/') && response.ok())pickupCode=(await response.json()).code
  await route.fulfill({response})
 })
 await context.route('https://payments.kashier.io/session/**',async route=>{
  const id=new URL(route.request().url()).pathname.split('/').pop()
  await route.fulfill({contentType:'text/html',body:`<h1>Controlled provider checkout</h1><a href="http://localhost:5174/orders/${id}">Return to order</a>`})
 })
 const hub=await context.newPage()
 await hub.goto('http://localhost:5174/login')
 await hub.getByLabel('Phone number',{exact:true}).fill(fixture.phone)
 await hub.getByLabel('Four-digit PIN',{exact:true}).fill(fixture.pin)
 await hub.getByRole('button',{name:'Sign in',exact:true}).click()
 await expect(hub.getByRole('link',{name:/My prescriptions/})).toBeVisible()
 await hub.goto('http://localhost:5174/prescriptions')
 await hub.getByRole('button',{name:'Claim prescription',exact:true}).click()
 await hub.getByRole('dialog').getByRole('button',{name:'Claim prescription',exact:true}).click()
 await hub.getByRole('link',{name:/Fictional Doctor/}).click()
 await hub.getByRole('button',{name:/Select Kiosk ·/}).click()
 await hub.getByLabel('Packs to buy',{exact:true}).fill('2')
 await hub.getByRole('button',{name:'Review selection',exact:true}).click()
 await hub.getByRole('button',{name:'Pay with Kashier',exact:true}).click()
 await hub.getByRole('link',{name:'Return to order',exact:true}).click()
 await hub.getByRole('button',{name:'Show pickup code',exact:true}).click({timeout:30000})
 await expect(hub.locator('.hub-pickup-qr svg')).toBeVisible()
 expect(pickupCode).toMatch(/^HAVE-PICKUP:/)
 const kiosk=await context.newPage()
 await kiosk.setViewportSize({width:1024,height:600})
 await kiosk.goto('http://localhost:5173')
 await expect(kiosk.getByRole('button',{name:/Touch to start/})).toBeVisible()
 await kiosk.keyboard.type(pickupCode)
 await kiosk.keyboard.press('Enter')
 await kiosk.getByRole('button',{name:'Collect order',exact:true}).click()
 await expect(kiosk.getByRole('heading',{name:'Order collected'})).toBeVisible()
 await kiosk.getByRole('button',{name:'Finish',exact:true}).click()
 await expect(kiosk.getByRole('button',{name:/Touch to start/})).toBeVisible()
 await hub.goto(`http://localhost:5174/prescriptions/${fixture.rx_id}`)
 await context.close()
})
