import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';

const queries=[
 ['Give me a veg meal under 300',false],['Show me dosa under 150',false],
 ['Suggest Jain-friendly food',true],['Give me spicy vegetarian lunch',true],
 ['Order me one masala dosa',false],['What is biryani?',false],
 ['Show my cart',false],['Write a Python function',false]
] as const;
const apiBase=process.env.PLAYWRIGHT_API_URL??'';
for(const width of [1440,390]){
 test('homepage submits once and continues on '+width,async({page,request})=>{
  test.setTimeout(120000);await page.setViewportSize({width,height:width===390?844:900});
  const auth=await request.post(apiBase+'/api/eval/token',{data:{city:'Bengaluru',diet:'nonveg',allergens:[],budget:10000}});
  const {token}=await auth.json();
  await page.addInitScript(t=>{localStorage.setItem('twiggy-token',t);localStorage.setItem('twiggy-city','Bengaluru')},token);
  const calls:{text:string;requestId:string}[]=[],errors:string[]=[];
  page.on('request',r=>{if(r.url().includes('/api/chat')&&r.method()==='POST')calls.push(r.postDataJSON())});
  page.on('pageerror',e=>errors.push(e.message));
  for(const [query,hasCards] of queries){
   await page.goto('/');const home=page.getByRole('textbox',{name:'Ask Genie'});
   await home.fill(query);
   const [response]=await Promise.all([page.waitForResponse(r=>r.url().includes('/api/chat')&&r.request().method()==='POST'),home.press('Enter')]);
   expect(response.ok()).toBeTruthy();await response.finished();
   await expect(page).toHaveURL(/\/genie$/);
   const input=page.getByPlaceholder('Ask Genie anything about food…');
   await expect(input).toHaveValue('');await expect(page.getByRole('button',{name:'Send'})).toBeVisible();
   await expect(page.locator('.bubble.user')).toHaveCount(1);
   await expect(page.locator('.bubble.user')).toContainText(query);
   await expect(page.locator('.bubble.assistant')).not.toHaveText(/^Genie\s*$/);
   if(hasCards)await expect(page.locator('.chat-food-card').first()).toBeVisible();
   expect(calls.filter(c=>c.text===query)).toHaveLength(1);
   await page.reload();await expect(page.getByPlaceholder('Ask Genie anything about food…')).toBeVisible();
   expect(calls.filter(c=>c.text===query)).toHaveLength(1);
  }
  await page.goto('/');const home=page.getByRole('textbox',{name:'Ask Genie'});await home.fill('Give me dosa');
  const [first]=await Promise.all([page.waitForResponse(r=>r.url().includes('/api/chat')&&r.request().method()==='POST'),home.press('Enter')]);await first.finished();
  const input=page.getByPlaceholder('Ask Genie anything about food…');await expect(page.getByRole('button',{name:'Send'})).toBeVisible();
  await input.fill('Show me dosa under 150');
  const [follow]=await Promise.all([page.waitForResponse(r=>r.url().includes('/api/chat')&&r.request().method()==='POST'),input.press('Enter')]);await follow.finished();
  await expect(page.locator('.bubble.user')).toHaveCount(2);
  expect(calls.filter(c=>c.text==='Show me dosa under 150')).toHaveLength(2);
  await page.goBack();await page.goForward();await expect(page.getByPlaceholder('Ask Genie anything about food…')).toBeVisible();
  expect(calls).toHaveLength(10);expect(errors).toEqual([]);
 });
}

test('submission IDs replay results and reject changed text',async({request})=>{
 const auth=await request.post(apiBase+'/api/eval/token',{data:{city:'Bengaluru',diet:'nonveg',allergens:[],budget:10000}});
 const {token}=await auth.json(),headers={Authorization:'Bearer '+token};
 const data={text:'Show my cart',requestId:randomUUID()};
 const first=await request.post(apiBase+'/api/chat',{headers,data});expect(first.ok()).toBeTruthy();const body=await first.text();
 const events=(s:string)=>s.split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));
 const replay=await request.post(apiBase+'/api/chat',{headers,data});expect(events(await replay.text())).toEqual(events(body));
 const conflict=await request.post(apiBase+'/api/chat',{headers,data:{...data,text:'Different message'}});expect(conflict.status()).toBe(409);
});

test('pending homepage query survives login and rapid submission',async({page,request})=>{
 test.setTimeout(60000);
 const email=randomUUID()+'@example.com',password='Test-password-12345';
 const register=await request.post(apiBase+'/api/auth/register',{data:{name:'Home Test',email,password}});
 expect(register.ok()).toBeTruthy();
 let count=0;page.on('request',r=>{if(r.url().includes('/api/chat')&&r.method()==='POST')count++});
 await page.goto('/');const home=page.getByRole('textbox',{name:'Ask Genie'});await home.fill('Show my cart');
 await home.press('Enter');await expect(page.getByRole('link',{name:'Log in'}).last()).toBeVisible();
 await page.getByRole('link',{name:'Log in'}).last().click();
 await page.getByLabel('Email').fill(email);await page.getByLabel('Password').fill(password);
 const [response]=await Promise.all([page.waitForResponse(r=>r.url().includes('/api/chat')),page.getByRole('button',{name:'Log in',exact:true}).click()]);
 await response.finished();await expect(page.locator('.bubble.user')).toContainText('Show my cart');expect(count).toBe(1);
 const input=page.getByPlaceholder('Ask Genie anything about food…');await input.fill('Give me dosa');
 const [next]=await Promise.all([page.waitForResponse(r=>r.url().includes('/api/chat')),input.press('Enter')]);
 await next.finished();await expect(page.getByRole('button',{name:'Send'})).toBeVisible();
 await page.getByRole('button',{name:'Find spicy vegetarian food under ₹300.'}).click();
 await expect(page.locator('.bubble.user')).toHaveCount(3);
 await expect(page.getByRole('button',{name:'Send'})).toBeVisible();expect(count).toBe(3);
});

test('rapid submits and retry reuse the same submission',async({page,request})=>{
 const auth=await request.post(apiBase+'/api/eval/token',{data:{city:'Bengaluru',diet:'nonveg',allergens:[],budget:10000}});
 const {token}=await auth.json();
 await page.addInitScript(t=>localStorage.setItem('twiggy-token',t),token);
 const ids:string[]=[];
 await page.route('**/api/chat',async route=>{
  ids.push(route.request().postDataJSON().requestId);
  if(ids.length===1)await route.abort('failed');else await route.continue();
 });
 await page.goto('/');await page.getByRole('textbox',{name:'Ask Genie'}).fill('Show my cart');
 await page.locator('form.ask').evaluate((form:HTMLFormElement)=>{form.requestSubmit();form.requestSubmit()});
 await expect(page.getByRole('button',{name:'Retry'})).toBeVisible();
 expect(ids).toHaveLength(1);
 const [response]=await Promise.all([page.waitForResponse(r=>r.url().includes('/api/chat')),page.getByRole('button',{name:'Retry'}).click()]);
 await response.finished();await expect(page.locator('.bubble.user')).toHaveCount(1);
 expect(ids).toHaveLength(2);expect(ids[1]).toBe(ids[0]);
 const input=page.getByPlaceholder('Ask Genie anything about food…');
 await input.fill('first line');await input.press('Shift+Enter');await input.press('b');
 await expect(input).toHaveValue('first line\nb');
});
