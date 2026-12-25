import { PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';
const db = new PrismaClient();
const root = 'data/official/twiggy_genie_v1';
const restaurants = JSON.parse(await readFile(root+'/restaurants.json','utf8'));
const dishes = JSON.parse(await readFile(root+'/dishes.json','utf8'));
try {
 for (const r of restaurants) {
  const {open_hours,is_open,price_band,...rest}=r;
  const data={...rest,openHours:open_hours,isOpen:is_open,priceBand:price_band};
  await db.restaurant.upsert({where:{id:r.id},create:data,update:data});
 }
 for (let i=0;i<dishes.length;i+=100) {
  await db.$transaction(dishes.slice(i,i+100).map((d:any)=>{
   const data={id:d.id,restaurantId:d.restaurant_id,name:d.name,vegType:d.veg_type,jainFriendly:d.jain_friendly,spiceLevel:d.spice_level,allergens:d.allergens,allergensKnown:d.allergens.length>0,price:d.price*100,prepMinutes:d.prep_minutes,rating:d.rating};
   return db.dish.upsert({where:{id:d.id},create:data,update:data});
  }));
 }
 console.log('Seeded',restaurants.length,'restaurants and',dishes.length,'dishes');
} finally {await db.$disconnect();}