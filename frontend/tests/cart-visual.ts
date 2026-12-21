import {expect,type Page} from '@playwright/test'

export async function checkCartHover(page:Page) {
 const button=page.locator('#cart-button')
 await expect(button.locator('svg')).toBeVisible()
 await button.hover()
 const frames=await button.evaluate(async node=>{
   const samples=[]
   for(let index=0;index<12;index++){
     await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
     const style=getComputedStyle(node),box=node.getBoundingClientRect(),icon=node.querySelector('svg')!.getBoundingClientRect()
     samples.push({background:style.backgroundColor,image:style.backgroundImage,offsetX:Math.abs(box.x+box.width/2-icon.x-icon.width/2),offsetY:Math.abs(box.y+box.height/2-icon.y-icon.height/2)})
   }
   return samples
 })
 for(const frame of frames){expect(frame.background).not.toBe('rgb(0, 0, 0)');expect(frame.image).toBe('none');expect(frame.offsetX).toBeLessThan(1);expect(frame.offsetY).toBeLessThan(1)}
}
