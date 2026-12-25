import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const resolved=JSON.parse(readFileSync('data/resolved-dish-images.json','utf8')) as {dishId:string;path:string}[];
const restaurants=JSON.parse(readFileSync('data/official/twiggy_genie_v1/restaurants.json','utf8')) as {id:string;city:string}[];
const byId=new Map(restaurants.map(r=>[r.id,r.city]));
test('switching cities resets pagination and never displays another city',async({page})=>{
 await page.goto('/restaurants?page=2');
 await expect(page.getByRole('heading',{name:'Restaurants in Bengaluru'})).toBeVisible();
 for(const city of ['Hyderabad','Chennai','Mumbai','Delhi','Pune','Bengaluru']){
  await page.getByRole('button',{name:'Select delivery city'}).click();
  await page.getByRole('button',{name:city,exact:true}).click();
  await expect(page.getByRole('heading',{name:'Restaurants in '+city})).toBeVisible();
  await expect(page.locator('.restaurant-card').first()).toBeVisible();
  await expect(page.getByText('Page 1',{exact:true})).toBeVisible();
  const links=await page.locator('.restaurant-card').evaluateAll(els=>els.map(e=>e.getAttribute('href')??''));
  const ids=links.map(h=>h.split('/').at(-1)!);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.every(id=>byId.get(id)===city)).toBe(true);
 }
});
test('variant IDs resolve to the verified same-dish image',async({page})=>{
 await page.goto('/restaurants/R007');
 const unknown=page.locator('[data-entity-id="D0155"]');
 await expect(unknown.locator('img')).toHaveAttribute('src',resolved.find(d=>d.dishId==='D0155')!.path);
 await expect(page.locator('.catalog-placeholder')).toHaveCount(0);
 await page.goto('/restaurants/R001');
 const vada=page.locator('.menu-item').filter({has:page.getByRole('heading',{name:'Medu Vada',exact:true})}).first();
 await expect(vada.locator('img')).toHaveAttribute('src','/catalog/dish/D0006.webp');
});
test('city change warns about a cart and keeps its contents',async({page,request})=>{
 const user=await request.post('/api/eval/token',{data:{city:'Pune',diet:'nonveg',allergens:[],budget:10000}});
 const {token}=await user.json();
 const headers={Authorization:'Bearer '+token};
 const results=await (await request.get('/api/restaurants?city=Pune',{headers})).json();
 const dish=results.restaurants[0].dishes[0];
 await request.post('/api/cart/items',{headers,data:{dish_id:dish.id,quantity:1}});
 await page.addInitScript(t=>{localStorage.setItem('twiggy-token',t);localStorage.setItem('twiggy-city','Pune')},token);
 await page.goto('/restaurants');
 await expect(page.getByRole('heading',{name:'Restaurants in Pune'})).toBeVisible();
 await page.getByRole('button',{name:'Select delivery city'}).click();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Delhi',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Restaurants in Delhi'})).toBeVisible();
 await page.getByRole('link',{name:'Cart',exact:true}).click();
 await expect(page.getByText(/Your cart belongs to Pune/)).toBeVisible();
 await expect(page.getByRole('heading',{name:dish.name,exact:true})).toBeVisible();
});
