import {test,expect} from '@playwright/test';
test('menu-first identities retain official IDs and filter actual dishes',async({page,request})=>{
 for(const [id,name,cuisine,dish] of [
  ['R001','Dakshin Kitchen','South Indian','Mysore Masala Dosa'],
  ['R031','The Dessert House','Desserts','Gulab Jamun'],
  ['R085','Southern Spice Kitchen','South Indian','Masala Dosa']
 ]){
  const response=await request.get('/api/public/restaurants/'+id+'?city=Bengaluru');
  expect(response.ok()).toBeTruthy();
  const official=await response.json();expect(official.id).toBe(id);expect(official.cuisine).toBe(cuisine);
  await page.goto('/restaurants/'+id);
  await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
  await page.locator('.detail-hero img').evaluate(async(el:HTMLImageElement)=>{await el.decode()});
  await expect(page.locator('.detail-hero .catalog-image')).toHaveAttribute('data-loading','false');
  await page.waitForTimeout(250);
  await page.screenshot({path:'reports/screenshots/'+id.toLowerCase()+'-menu-first.png'});
  await expect(page.locator('.detail-hero img')).toHaveAttribute('src','/catalog/restaurant/'+id.toLowerCase()+'-menu-v3.webp');
  await page.getByPlaceholder('Search this menu').fill(dish);
  await expect(page.getByRole('heading',{name:dish,exact:true}).first()).toBeVisible();
  await page.getByPlaceholder('Search this menu').fill('no such dish');
  await expect(page.getByText('No dishes match your filters.')).toBeVisible();
 }
});
test('mobile menu keeps the cart accessible after adding a dish',async({page,request})=>{
 const auth=await request.post('/api/eval/token',{data:{city:'Bengaluru',diet:'nonveg',allergens:[],budget:10000}});
 const {token}=await auth.json();
 await page.addInitScript(t=>{localStorage.setItem('twiggy-token',t);localStorage.setItem('twiggy-city','Bengaluru')},token);
 await page.setViewportSize({width:390,height:844});
 await page.goto('/restaurants/R001');
 await page.getByRole('button',{name:'Add',exact:true}).first().click();
 await expect(page.locator('.mobile-menu-cart')).toBeVisible();
 await page.locator('.mobile-menu-cart').click();
 await expect(page.getByRole('heading',{name:'Shopping cart'})).toBeVisible();
});
