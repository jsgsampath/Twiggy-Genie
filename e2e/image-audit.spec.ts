import {test,expect,type Page} from '@playwright/test';
import {mkdir,writeFile,readFile} from 'node:fs/promises';

const registry=JSON.parse(await readFile('data/image-registry.json','utf8')) as {entityType:string;entityId:string;localPath:string|null;verification:string}[];
const paths=new Map(registry.filter(e=>e.verification==='verified').map(e=>[e.entityType+':'+e.entityId,e.localPath]));
const resolved=JSON.parse(await readFile('data/resolved-dish-images.json','utf8')) as {dishId:string;path:string}[];
for(const d of resolved)paths.set('dish:'+d.dishId,d.path);
async function inspect(page:Page,label:string){
 const images=await page.locator('img').evaluateAll(async els=>{
  await Promise.all(els.map(async e=>{const img=e as HTMLImageElement;img.loading='eager';try{await img.decode()}catch{}}));
  return els.map(e=>{const img=e as HTMLImageElement,owner=img.closest('[data-entity-id]');return {src:img.getAttribute('src'),width:img.naturalWidth,height:img.naturalHeight,complete:img.complete,id:owner?.getAttribute('data-entity-id'),kind:owner?.getAttribute('data-entity-type')}});
 });
 const broken=images.filter(i=>!i.src||!i.complete||!i.width||!i.height);
 const mismatched=images.filter(i=>i.id&&paths.get(i.kind+':'+i.id)!==i.src);
 expect(broken, label+' broken images').toEqual([]);expect(mismatched,label+' incorrect ID paths').toEqual([]);
 const pending=await page.locator('.catalog-placeholder').evaluateAll(els=>els.map(e=>({id:e.closest('[data-entity-id]')?.getAttribute('data-entity-id'),name:e.querySelector('strong')?.textContent})));
 expect(pending,label+' catalogue placeholders').toEqual([]);
 return {label,images:images.length,catalogueImages:images.filter(i=>i.id).length,placeholders:pending.length,pending,broken:broken.length,mismatched:mismatched.length};
}
test('audit desktop, mobile, city, menu and recommendation images',async({page,request})=>{
 test.setTimeout(120000);
 await mkdir('reports/screenshots',{recursive:true});
 const errors:string[]=[],results:Awaited<ReturnType<typeof inspect>>[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push('Console '+m.text())});
 page.on('response',r=>{if(r.request().resourceType()==='image'&&r.status()>=400)errors.push('Image HTTP '+r.status()+' '+r.url())});
 page.on('requestfailed',r=>{if(r.resourceType()==='image')errors.push('Image request failed '+r.url())});
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/');await expect(page.getByRole('heading',{name:'Featured restaurants'})).toBeVisible();
 await expect(page.locator('.restaurant-card img').first()).toBeVisible();
 results.push(await inspect(page,'desktop home'));
 await page.screenshot({path:'reports/screenshots/home-desktop.png',fullPage:true});
 for(const title of ['Vegetarian picks','Jain-friendly picks']){
  const section=page.locator('section').filter({has:page.getByRole('heading',{name:title,exact:true})}).last();
  await section.screenshot({path:'reports/screenshots/'+title.toLowerCase().replaceAll(' ','-')+'.png'});
 }
 await page.reload();await expect(page.locator('.restaurant-card img').first()).toBeVisible();results.push(await inspect(page,'home after refresh'));
 for(const city of ['Hyderabad','Chennai','Mumbai','Delhi','Pune','Bengaluru']){
  await page.getByRole('button',{name:'Select delivery city'}).click();await page.getByRole('button',{name:city,exact:true}).click();
  await expect(page.getByText('Popular kitchens near you in '+city)).toBeVisible();
  await expect(page.locator('.restaurant-card img').first()).toBeVisible();
  results.push(await inspect(page,'home '+city));
 }
 await page.goto('/restaurants/R001');await expect(page.locator('.detail-hero img')).toBeVisible();
 results.push(await inspect(page,'restaurant menu'));await page.screenshot({path:'reports/screenshots/restaurant-menu.png',fullPage:true});
 const auth=await request.post('/api/eval/token',{data:{city:'Bengaluru',diet:'nonveg',allergens:[],budget:10000}});
 const {token}=await auth.json();const response=await request.get('/api/restaurants?city=Bengaluru',{headers:{Authorization:'Bearer '+token}});const data=await response.json();
 await page.addInitScript(t=>{localStorage.setItem('twiggy-token',t);localStorage.setItem('twiggy-city','Bengaluru')},token);
 await page.route('**/api/chat',route=>route.fulfill({status:200,contentType:'text/event-stream',body:[{type:'tool',name:'search_restaurants',isError:false,result:data},{type:'text',text:'Here are your matches.'},{type:'done'}].map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')}));
 await page.goto('/genie');await page.getByPlaceholder('Ask Genie anything about food…').fill('Suggest lunch');await page.getByRole('button',{name:'Send'}).click();
 await expect(page.locator('.chat-food-cards').first()).toBeVisible();results.push(await inspect(page,'Genie recommendations with mocked stream'));
 await page.screenshot({path:'reports/screenshots/genie-recommendations.png'});
 const restaurant=data.restaurants.find((r:any)=>r.isOpen&&r.dishes.some((d:any)=>paths.has('dish:'+d.id)));
 const dish=restaurant.dishes.find((d:any)=>paths.has('dish:'+d.id));
 const added=await request.post('/api/cart/items',{headers:{Authorization:'Bearer '+token},data:{dish_id:dish.id,quantity:1}});expect(added.ok()).toBeTruthy();
 await page.goto('/cart');await expect(page.locator('.cart-line img').first()).toBeVisible();results.push(await inspect(page,'cart'));
 await page.getByRole('link',{name:'Review order'}).click();await expect(page.locator('.cart-line img').first()).toBeVisible();results.push(await inspect(page,'checkout'));
 await page.getByRole('button',{name:'Confirm and place order'}).click();await expect(page.getByRole('heading',{name:'Order confirmed'})).toBeVisible();
 await expect(page.locator('.tracking-cover img')).toBeVisible();results.push(await inspect(page,'order tracking'));
 await page.goto('/orders');await expect(page.locator('.order-card img').first()).toBeVisible();results.push(await inspect(page,'order history'));
 await page.setViewportSize({width:390,height:844});await page.goto('/');await expect(page.locator('.restaurant-card img').first()).toBeVisible();
 results.push(await inspect(page,'mobile home'));await page.screenshot({path:'reports/screenshots/home-mobile.png',fullPage:true});
 await writeFile('reports/browser-image-audit.json',JSON.stringify({results,errors},null,2)+'\n');
 expect(errors).toEqual([]);
});
