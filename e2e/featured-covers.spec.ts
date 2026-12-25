import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const presentation=JSON.parse(await readFile('data/restaurant-presentation.json','utf8')) as {restaurantId:string;displayName:string;coverImage:string}[];
test('featured covers match the API and load in Chromium',async({page,request})=>{
 const response=await request.get('/api/public/restaurants?city=Bengaluru');
 expect(response.ok()).toBeTruthy();
 const {restaurants}=await response.json();
 await page.goto('/');
 const section=page.locator('section').filter({has:page.getByRole('heading',{name:'Featured restaurants',exact:true})});
 for(const id of ['R001','R031','R073','R085']){
  const row=restaurants.find((r:{id:string})=>r.id===id);
  const path=presentation.find(p=>p.restaurantId===id)!.coverImage;
  expect(row.imagePath).toBe(path);
  const image=section.locator('[data-entity-id="'+id+'"] img');
  await expect(image).toHaveAttribute('src',path);
  await image.evaluate(async(el:HTMLImageElement)=>{el.loading='eager';await el.decode()});
  expect(await image.evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBeGreaterThan(0);
 }
 await page.reload();
 await expect(section.locator('[data-entity-id="R001"] img')).toHaveAttribute('src',presentation.find(p=>p.restaurantId==='R001')!.coverImage);
});
