import {test,expect} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
const sizes=[{width:1440,height:900},{width:1024,height:768},{width:768,height:1024},{width:390,height:844},{width:375,height:667}];
for(const size of sizes){
 test('category navigation stays outside the scrolling menu '+size.width,async({page,request})=>{
  test.setTimeout(60000);await page.setViewportSize(size);
  const auth=await request.post('/api/eval/token',{data:{city:'Bengaluru',diet:'nonveg',allergens:[],budget:10000}});
  const {token}=await auth.json();
  await page.addInitScript(t=>{localStorage.setItem('twiggy-token',t);localStorage.setItem('twiggy-city','Bengaluru')},token);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/restaurants/R001');
  const nav=page.getByRole('navigation',{name:'Menu categories'}),scroll=page.locator('.menu-scroll-content');
  await expect(nav).toBeVisible();await expect(scroll).toBeVisible();
  const initial=await nav.boundingBox(),header=await page.locator('header').boundingBox();
  expect(initial!.y).toBeGreaterThanOrEqual(header!.y+header!.height);
  const labels=await nav.getByRole('link').allTextContents();
  expect(labels.length).toBeGreaterThan(1);
  for(const label of labels){
   const link=nav.getByRole('link',{name:label,exact:true});
   await link.click();await expect(link).toHaveAttribute('aria-current','location');
   const id=(await link.getAttribute('href'))!.slice(1);
   await expect.poll(async()=>await page.locator('#'+id).evaluate(el=>{
    const parent=el.closest('.menu-scroll-content')!,a=el.getBoundingClientRect(),b=parent.getBoundingClientRect();
    return a.top<b.bottom&&a.bottom>b.top;
   })).toBe(true);
   const bar=await nav.boundingBox(),area=await scroll.boundingBox();
   expect(Math.abs(bar!.y-initial!.y)).toBeLessThan(2);
   expect(area!.y).toBeGreaterThanOrEqual(bar!.y+bar!.height-1);
   expect(await page.evaluate(()=>window.scrollY)).toBe(0);
  }
  await scroll.hover();await page.mouse.wheel(0,-10000);
  await expect(nav.getByRole('link',{name:labels[0],exact:true})).toHaveAttribute('aria-current','location');
  await scroll.hover();await page.mouse.wheel(0,10000);
  await expect(nav.getByRole('link',{name:labels.at(-1)!,exact:true})).toHaveAttribute('aria-current','location');
  await nav.getByRole('link',{name:labels[0],exact:true}).click();
  await page.locator('#dish-D0008').getByRole('button',{name:'Add',exact:true}).click();
  await expect(page.locator('#dish-D0008').getByRole('button',{name:/Increase/})).toBeVisible();
  const cart=await (await request.get('/api/cart',{headers:{Authorization:'Bearer '+token}})).json();
  expect(cart.items[0].quantity).toBe(1);
  if(size.width===1440||size.width===390){
   await nav.getByRole('link',{name:labels[1],exact:true}).click();
   const sectionId=(await nav.getByRole('link',{name:labels[1],exact:true}).getAttribute('href'))!.slice(1);
   await expect.poll(()=>page.locator('#'+sectionId).evaluate(el=>{
    const a=el.getBoundingClientRect(),b=el.closest('.menu-scroll-content')!.getBoundingClientRect();
    return Math.abs(a.top-b.top)<16;
   })).toBe(true);
   await mkdir('reports/screenshots',{recursive:true});
   await page.screenshot({path:'reports/screenshots/menu-navigation-'+size.width+'.png'});
  }
  expect(errors).toEqual([]);
 });
}
test('shared menu layout works across all six cities',async({page})=>{
 test.setTimeout(90000);
 const restaurants=JSON.parse(await readFile('data/official/twiggy_genie_v1/restaurants.json','utf8')) as {id:string;city:string}[];
 const results=[];
 await page.goto('/');
 for(const city of ['Bengaluru','Hyderabad','Chennai','Mumbai','Delhi','Pune']){
  const r=restaurants.find(x=>x.city===city)!;
  await page.evaluate(c=>localStorage.setItem('twiggy-city',c),city);
  await page.goto('/restaurants/'+r.id);
  const nav=page.getByRole('navigation',{name:'Menu categories'}),links=nav.getByRole('link');
  await expect(nav).toBeVisible();expect(await links.count()).toBeGreaterThan(0);
  await links.last().click();await expect(links.last()).toHaveAttribute('aria-current','location');
  results.push({city,restaurant:r.id,categories:await links.count()});
 }
 await writeFile('reports/menu-navigation-browser.json',JSON.stringify({sizes,results},null,2)+'\n');
});
