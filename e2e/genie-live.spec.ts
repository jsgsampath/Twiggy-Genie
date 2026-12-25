import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
test('live Groq discovery, context reset and food knowledge',async({page,request})=>{
 test.skip(process.env.LIVE_GROQ_BROWSER!=='1','Live Groq inference requires explicit authorization');
 test.setTimeout(120000);
 const auth=await request.post('/api/eval/token',{data:{city:'Bengaluru',diet:'nonveg',allergens:[],budget:1000}});
 expect(auth.ok()).toBeTruthy();const {token}=await auth.json();
 await page.addInitScript(t=>{localStorage.setItem('twiggy-token',t);localStorage.setItem('twiggy-city','Bengaluru')},token);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/genie');
 const input=page.getByPlaceholder('Ask Genie anything about food…');
 const observations:unknown[]=[];
 for(const query of ['Spicy veg lunch under 300','Order something Jain-friendly','What is Jain food?']){
  const start=Date.now();await input.fill(query);
  const [response]=await Promise.all([page.waitForResponse(r=>r.url().includes('/api/chat')&&r.request().method()==='POST'),page.getByRole('button',{name:'Send'}).click()]);
  await response.finished();
  const events=(await response.text()).split('\n\n').filter(s=>s.startsWith('data: ')).map(s=>JSON.parse(s.slice(6)));
  expect(events.filter(e=>e.type==='error')).toEqual([]);expect(events.some(e=>e.type==='done')).toBeTruthy();
  const dishes=events.filter(e=>e.type==='recommendations').flatMap(e=>e.restaurants.flatMap((r:any)=>r.dishes.map((d:any)=>({...d,city:r.city}))));
  if(query.startsWith('Spicy')){
   expect(dishes.length).toBeGreaterThan(0);
   for(const d of dishes){expect(d.vegType).toBe('veg');expect(d.spiceLevel).toBeGreaterThanOrEqual(4);expect(d.price).toBeLessThanOrEqual(30000);expect(d.city).toBe('Bengaluru')}
  }else if(query.startsWith('Order')){
   expect(dishes.length).toBeGreaterThan(0);
   for(const d of dishes){expect(d.jainFriendly).toBe(true);expect(d.vegType).toBe('veg')}
   expect(dishes.some((d:any)=>d.price>30000)).toBeTruthy();
  }else expect(events.filter(e=>e.type==='tool')).toEqual([]);
  observations.push({query,ms:Date.now()-start,dishes:dishes.length,tools:events.filter(e=>e.type==='tool').map(e=>e.name)});
 }
 await mkdir('reports/screenshots',{recursive:true});
 await page.screenshot({path:'reports/screenshots/genie-live-intelligence.png',fullPage:true});
 await writeFile('reports/genie-live-browser.json',JSON.stringify({observations,errors},null,2)+'\n');
 expect(errors).toEqual([]);
});
