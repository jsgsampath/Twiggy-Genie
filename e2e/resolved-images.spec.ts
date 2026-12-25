import {test,expect} from '@playwright/test';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
test('all catalogue menus and local image URLs resolve in Chromium',async({page,request})=>{
 test.setTimeout(180000);
 const restaurants=await read('data/official/twiggy_genie_v1/restaurants.json') as {id:string;city:string}[];
 const resolved=await read('data/resolved-dish-images.json') as {dishId:string;path:string;small:string;name:string}[];
 const registry=await read('data/image-registry.json') as {entityType:string;entityId:string;localPath:string;smallPath:string;verification:string}[];
 const dishes=new Map(resolved.map(d=>[d.dishId,d.path]));
 const covers=new Map(registry.filter(r=>r.entityType==='restaurant'&&r.verification==='verified').map(r=>[r.entityId,r.localPath]));
 let checked=0;
 for(let i=0;i<restaurants.length;i+=8){
  await Promise.all(restaurants.slice(i,i+8).map(async r=>{
   const response=await request.get('/api/public/restaurants/'+r.id+'?city='+r.city);
   expect(response.ok()).toBeTruthy();const menu=await response.json();
   expect(menu.imagePath).toBe(covers.get(r.id));
   for(const d of menu.dishes){expect(d.imagePath, d.id).toBe(dishes.get(d.id));checked++}
  }));
 }
 expect(checked).toBe(3000);
 const paths=[...new Set([...resolved.flatMap(d=>[d.path,d.small]),...registry.filter(r=>r.entityType==='restaurant'&&r.verification==='verified').flatMap(r=>[r.localPath,r.smallPath])])];
 await page.goto('/');
 const failures=await page.evaluate(async paths=>{
  const errors:string[]=[];
  for(let i=0;i<paths.length;i+=16)await Promise.all(paths.slice(i,i+16).map(async path=>{
   try{const img=new Image();img.src=path;await img.decode();if(!img.naturalWidth)errors.push(path)}catch{errors.push(path)}
  }));
  return errors;
 },paths);
 expect(failures).toEqual([]);
 await mkdir('reports/screenshots',{recursive:true});
 const examples=['Peanut Chikki (Special)','Gulab Jamun (Regular)','Gulab Jamun (Special)','Kadai Paneer (Combo)','Egg Fried Rice','Chilli Paneer'];
 const official=await read('data/official/twiggy_genie_v1/dishes.json') as {id:string;name:string;restaurant_id:string}[];
 for(const name of examples){
  const d=official.find(x=>x.name===name);expect(d,name).toBeTruthy();
  const city=restaurants.find(r=>r.id===d!.restaurant_id)!.city;
  await page.evaluate(c=>localStorage.setItem('twiggy-city',c),city);
  await page.goto('/restaurants/'+d!.restaurant_id);
  const image=page.locator('[data-entity-id="'+d!.id+'"] img');
  await expect(image).toHaveAttribute('src',dishes.get(d!.id)!);
  await image.evaluate((img:HTMLImageElement)=>{img.loading='eager';return img.decode()});
 }
 await page.screenshot({path:'reports/screenshots/resolved-dish-menu.png',fullPage:true});
 await writeFile('reports/browser-resolved-images.json',JSON.stringify({restaurants:restaurants.length,dishes:checked,decodedAssetPaths:paths.length,failures,examples},null,2)+'\n');
});
