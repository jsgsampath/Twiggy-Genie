import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const restaurants=JSON.parse(await readFile('data/official/twiggy_genie_v1/restaurants.json','utf8')) as {id:string;city:string}[];
const manifest=JSON.parse(await readFile('web/src/verified-images.json','utf8')) as {restaurant:Record<string,{path:string}>};
test('all official restaurant covers load from the API and cards',async({page,request})=>{
 test.setTimeout(180000);
 const seen=new Set<string>();
 for(const city of [...new Set(restaurants.map(r=>r.city))]){
  await page.goto('/');
  await page.evaluate(c=>localStorage.setItem('twiggy-city',c),city);
  const total=restaurants.filter(r=>r.city===city).length;
  for(let n=1;n<=Math.ceil(total/12);n++){
   const response=await request.get('/api/public/restaurants?city='+encodeURIComponent(city)+'&page='+n);
   expect(response.ok()).toBeTruthy();
   const rows=(await response.json()).restaurants as {id:string;imagePath:string}[];
   await page.goto('/restaurants?page='+n);
   await expect(page.locator('.restaurant-card')).toHaveCount(rows.length);
   for(const row of rows){
    const path=manifest.restaurant[row.id]?.path;
    expect(path, row.id).toBeTruthy();
    expect(row.imagePath,row.id).toBe(path);
    const image=page.locator('[data-entity-id="'+row.id+'"] img');
    await expect(image).toHaveAttribute('src',path);
    await image.evaluate(async(el:HTMLImageElement)=>{el.loading='eager';await el.decode()});
    expect(await image.evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBeGreaterThan(0);
    seen.add(row.id);
   }
  }
  // The discovery endpoint defaults to open restaurants. Closed kitchens still
  // have publicly accessible menu covers.
  for(const row of restaurants.filter(r=>r.city===city&&!seen.has(r.id))){
   const response=await request.get('/api/public/restaurants/'+row.id);
   expect(response.ok()).toBeTruthy();
   const data=await response.json(),path=manifest.restaurant[row.id]?.path;
   expect(data.imagePath,row.id).toBe(path);
   await page.goto('/restaurants/'+row.id);
   const image=page.locator('.detail-hero [data-entity-id="'+row.id+'"] img');
   await expect(image).toHaveAttribute('src',path);
   await image.evaluate(async(el:HTMLImageElement)=>{el.loading='eager';await el.decode()});
   expect(await image.evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBeGreaterThan(0);
   seen.add(row.id);
  }
 }
 expect(seen.size).toBe(restaurants.length);
});
