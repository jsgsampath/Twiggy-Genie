import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
test('real Genie search, cart and responsive layout',async({page,request})=>{
 test.setTimeout(90000);
 const auth=await request.post('/api/eval/token',{data:{city:'Mumbai',diet:'nonveg',allergens:[],budget:10000}});
 expect(auth.ok()).toBeTruthy();const {token}=await auth.json();
 await page.addInitScript(t=>{localStorage.setItem('twiggy-token',t);localStorage.setItem('twiggy-city','Mumbai')},token);
 const errors:string[]=[],failed:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('requestfailed',r=>{if(!r.failure()?.errorText.includes('ABORTED'))failed.push(r.url()+': '+r.failure()?.errorText)});
 await page.goto('/genie');
 const input=page.getByPlaceholder('Ask Genie anything about food…');
 async function send(text:string){
  await input.fill(text);
  const [response]=await Promise.all([page.waitForResponse(r=>r.url().includes('/api/chat')&&r.request().method()==='POST'),page.getByRole('button',{name:'Send'}).click()]);
  await response.finished();await expect(page.getByRole('button',{name:'Send'})).toBeVisible();
 }
 const times:number[]=[];
 for(const [query,pattern] of [['dosann',/Dosa/i],['meals',/Thali/i],['biriyani',/Biryani/i],['chicken biryani',/Chicken Biryani/i]] as const){
  const start=Date.now();await send(query);
  const cards=page.locator('.chat-food-cards').last().locator('.chat-food-card');
  await expect(cards.first()).toBeVisible();
  for(const card of await cards.all())await expect(card.locator('b')).toHaveText(pattern);
  times.push(Date.now()-start);
 }
 await page.locator('.chat-food-cards').last().getByRole('button',{name:'Add',exact:true}).first().click();
 await expect(page.locator('.chat-cart .cart-line')).toHaveCount(1);
 await page.locator('.chat-food-cards').last().getByRole('button',{name:/Increase/}).first().click();
 await expect(page.locator('.chat-cart .quantity span').first()).toHaveText('2');
 await mkdir('reports/screenshots',{recursive:true});
 await page.screenshot({path:'reports/screenshots/genie-groq-search.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});await expect(input).toBeVisible();
 await page.screenshot({path:'reports/screenshots/genie-groq-mobile.png',fullPage:true});
 await writeFile('reports/genie-browser-check.json',JSON.stringify({timesMs:times,errors,failed},null,2)+'\n');
 expect(errors).toEqual([]);expect(failed).toEqual([]);
});
