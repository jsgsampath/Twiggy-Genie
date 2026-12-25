import { PrismaClient, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {presentationName,resolveRestaurantId} from './presentation.js';
import {diagnostic} from './diagnostics.js';
import {correctFoodText,findFoodPhrase,foodById,foodMatches} from './food-search.js';
export const db = new PrismaClient();
export class Fault extends Error { constructor(public status:number, public code:string, message:string){super(message)} }
export const fail=(code:string,message:string,status=400):never=>{throw new Fault(status,code,message)};
export const dietSchema=z.enum(['veg','jain','eggetarian','nonveg']);
export const cities=['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'] as const;
export const citySchema=z.string().trim().transform(v=>v.toLowerCase()==='bangalore'?'Bengaluru':cities.find(c=>c.toLowerCase()===v.toLowerCase())??v).pipe(z.enum(cities));
export const profileSchema=z.object({diet:dietSchema,allergens:z.array(z.string().trim().min(1).max(60)).max(30),city:citySchema,budget:z.number().int().min(1).max(100000)}).partial().strict();
const aliases:Record<string,string>={peanuts:'peanut',groundnut:'peanut',groundnuts:'peanut',nuts:'tree_nut',tree_nuts:'tree_nut',treenut:'tree_nut',milk:'dairy',eggs:'egg',prawns:'shellfish',shrimp:'shellfish',crustaceans:'shellfish',soya:'soy',wheat:'gluten',sesame_seeds:'sesame'};
export function allergen(s:string){const k=s.toLowerCase().trim().replace(/[\s-]+/g,'_');return aliases[k]??k}
export function compatible(d:{vegType:string;jainFriendly:boolean;allergens:string[];allergensKnown:boolean;available:boolean},p:{diet:string;allergens:string[]}){
 if(!d.available)return false;
 if(p.diet==='veg' && d.vegType!=='veg')return false;
 if(p.diet==='jain' && (d.vegType!=='veg'||!d.jainFriendly))return false;
 if(p.diet==='eggetarian' && !['veg','egg'].includes(d.vegType))return false;
 if(p.allergens.length && !d.allergensKnown)return false;
 if(p.allergens.some(a=>!['peanut','tree_nut','gluten','dairy','soy','egg','shellfish'].includes(allergen(a))))return false;
 const blocked=new Set(p.allergens.flatMap(a=>a.trim().toLowerCase()==='nuts'?['peanut','tree_nut']:[allergen(a)]));
 return !d.allergens.some(a=>blocked.has(allergen(a)));
}
export function eta(prep:number,r:{lat:number;lng:number},p:{lat:number|null;lng:number|null}){
 if(p.lat==null||p.lng==null)return prep+20;
 const rad=(n:number)=>n*Math.PI/180;
 const a=Math.sin(rad(p.lat-r.lat)/2)**2+Math.cos(rad(r.lat))*Math.cos(rad(p.lat))*Math.sin(rad(p.lng-r.lng)/2)**2;
 const km=6371*2*Math.asin(Math.sqrt(Math.min(1,a)));
 return prep+Math.ceil(km/20*60);
}
type Tx=Prisma.TransactionClient;
export async function locked<T>(userId:string,fn:(tx:Tx)=>Promise<T>){
 return db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
  return fn(tx);
 },{timeout:15000});
}
export async function profile(userId:string,tx:Tx=db){
 const p=await tx.profile.findUnique({where:{userId}});
 return p??fail('PROFILE','Profile not found',404);
}
export async function cart(userId:string,tx:Tx=db){
 const c=await tx.cart.findUnique({where:{userId},include:{items:{include:{dish:{include:{restaurant:true}}}}}});
 return c??fail('CART','Cart not found',404);
}
type CartData=Awaited<ReturnType<typeof cart>>;
type Profile=Awaited<ReturnType<typeof profile>>;
export function summarize(c:CartData,p:Profile){
 const subtotal=c.items.reduce((s,i)=>s+i.dish.price*i.quantity,0);
 const fee=c.items.length?2900:0;
 const valid=c.items.every(i=>compatible(i.dish,p)&&i.dish.restaurant.isOpen&&i.dish.restaurant.city===p.city);
 const total=subtotal+fee;
 const minutes=c.items.length?Math.max(...c.items.map(i=>eta(i.dish.prepMinutes,i.dish.restaurant,p))):0;
 return {...c,subtotal,fee,total,minutes,budget:p.budget*100,valid:valid&&total<=p.budget*100};
}
function fingerprint(c:CartData,p:Profile){
 return createHash('sha256').update(JSON.stringify([c.id,c.version,p.version,p.diet,p.allergens,p.city,p.budget,c.items.map(i=>[i.dishId,i.quantity,i.dish.price,i.dish.available,i.dish.restaurant.isOpen]).sort()])).digest('hex');
}
export async function getCart(id:string){return summarize(await cart(id),await profile(id))}
export async function changeCart(id:string,dishId:string,quantity:number,mode:'add'|'set'|'delta'='add',budgetLimit?:number,
 receipt?:{requestId:string;payloadHash:string}){
 if(!Number.isInteger(quantity)||(mode==='delta'?![-1,1].includes(quantity):quantity<0||quantity>20||(mode==='add'&&quantity===0)))fail('QUANTITY','Invalid quantity');
 return locked(id,async tx=>{
  if(receipt){
   const prior=await tx.genieAction.findUnique({where:{userId_requestId:{userId:id,requestId:receipt.requestId}}});
   if(prior){
    if(prior.payloadHash!==receipt.payloadHash)return fail('REPLAY','Request identifier was reused',409);
    return prior.result as unknown as ReturnType<typeof summarize>;
   }
  }
  const p=await profile(id,tx),c=await cart(id,tx);
  const existing=c.items.find(i=>i.dishId===dishId);
  const next=mode==='delta'?Math.max(0,(existing?.quantity??0)+quantity):mode==='add'?(existing?.quantity??0)+quantity:quantity;
  if(!existing&&next===0){
   const result=summarize(c,p);
   if(receipt)await tx.genieAction.create({data:{userId:id,requestId:receipt.requestId,payloadHash:receipt.payloadHash,
    result:JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue}});
   return result;
  }
  if(next>20)fail('QUANTITY','Maximum quantity is 20');
  if(next===0){if(existing)await tx.cartItem.delete({where:{id:existing.id}})}
  else if(existing&&next<existing.quantity){
   // Reducing an invalid cart must remain possible after preferences or city change.
   await tx.cartItem.update({where:{id:existing.id},data:{quantity:next}});
  }
  else {
   const d=await tx.dish.findUnique({where:{id:dishId},include:{restaurant:true}});
   if(!d||!d.restaurant.isOpen||d.restaurant.city!==p.city) return fail('UNAVAILABLE','Dish or restaurant unavailable');
   if(!compatible(d,p))fail('SAFETY','Dish does not meet dietary or allergen requirements');
   if(c.items.some(i=>i.dish.restaurantId!==d.restaurantId))fail('RESTAURANT','Cart contains items from another restaurant');
   await tx.cartItem.upsert({where:{cartId_dishId:{cartId:c.id,dishId}},create:{cartId:c.id,dishId,quantity:next},update:{quantity:next}});
   const updated=summarize(await cart(id,tx),p);
   if(budgetLimit!==undefined && updated.total>budgetLimit*100)fail('BUDGET','Cart exceeds the requested budget');
   if(!updated.valid)fail('BUDGET','Cart exceeds budget or contains unavailable items');
  }
  await tx.cart.update({where:{id:c.id},data:{version:{increment:1}}});
  await tx.orderConfirmation.updateMany({where:{userId:id,consumed:false},data:{consumed:true}});
  const result=summarize(await cart(id,tx),p);
  if(receipt)await tx.genieAction.create({data:{userId:id,requestId:receipt.requestId,payloadHash:receipt.payloadHash,
   result:JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue}});
  return result;
 });
}
export async function clearCart(id:string){return locked(id,async tx=>{
 const c=await cart(id,tx);await tx.cartItem.deleteMany({where:{cartId:c.id}});
 await tx.orderConfirmation.updateMany({where:{userId:id,consumed:false},data:{consumed:true}});
 await tx.cart.update({where:{id:c.id},data:{version:{increment:1}}});return summarize(await cart(id,tx),await profile(id,tx));
})}
// A single lock and transaction cover every requested item and the retry receipt.
export async function addGenieItems(id:string,items:{dishId:string;quantity:number}[],requestId:string,payloadHash:string,
 budgetLimit?:number,restrictions?:{diet?:string;allergens:string[];excluded:string[];unknownExclusion:boolean}){
 if(!items.length||items.length>10||items.some(i=>!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>20))
  return fail('QUANTITY','Invalid requested quantities');
 return locked(id,async tx=>{
  const receipt=await tx.genieAction.findUnique({where:{userId_requestId:{userId:id,requestId}}});
  if(receipt){
   if(receipt.payloadHash!==payloadHash)return fail('REPLAY','Request identifier was reused',409);
   return receipt.result;
  }
  const p=await profile(id,tx),c=await cart(id,tx);
  if(restrictions?.unknownExclusion)return fail('SAFETY','Cannot verify the requested restrictions');
  let restaurantId=c.items[0]?.dish.restaurantId;
  for(const item of items){
   const d=await tx.dish.findUnique({where:{id:item.dishId},include:{restaurant:true}});
   if(!d||!d.restaurant.isOpen||d.restaurant.city!==p.city)return fail('UNAVAILABLE','Dish or restaurant unavailable');
   if(!compatible(d,p)||restrictions&&(!compatible(d,{diet:restrictions.diet??'nonveg',allergens:restrictions.allergens})||
    restrictions.diet==='nonveg'&&d.vegType!=='nonveg'||restrictions.excluded.some(x=>x==='meat'?d.vegType==='nonveg':
     !!foodById.get(d.id)&&foodMatches(foodById.get(d.id)!,x))))return fail('SAFETY','Dish violates dietary or allergen restrictions');
   if(restaurantId&&restaurantId!==d.restaurantId)return fail('RESTAURANT','Cart contains items from another restaurant');
   restaurantId=d.restaurantId;
   const old=await tx.cartItem.findUnique({where:{cartId_dishId:{cartId:c.id,dishId:d.id}}});
   const quantity=(old?.quantity??0)+item.quantity;
   if(quantity>20)return fail('QUANTITY','Maximum quantity is 20');
   await tx.cartItem.upsert({where:{cartId_dishId:{cartId:c.id,dishId:d.id}},
    create:{cartId:c.id,dishId:d.id,quantity},update:{quantity}});
  }
  const updated=summarize(await cart(id,tx),p);
  if(!updated.valid||budgetLimit!==undefined&&updated.total>budgetLimit*100)return fail('BUDGET','Cart exceeds budget or violates restrictions');
  await tx.cart.update({where:{id:c.id},data:{version:{increment:1}}});
  await tx.orderConfirmation.updateMany({where:{userId:id,consumed:false},data:{consumed:true}});
  const result=JSON.parse(JSON.stringify(summarize(await cart(id,tx),p))) as Prisma.InputJsonValue;
  await tx.genieAction.create({data:{userId:id,requestId,payloadHash,result}});
  return result;
 });
}
export async function replaceCart(id:string,oldId:string,newId:string,budgetLimit?:number){return locked(id,async tx=>{
 const p=await profile(id,tx),c=await cart(id,tx),old=c.items.find(i=>i.dishId===oldId);
 if(!old)return fail('CART','The original item is not in your cart');
 if(oldId===newId)return summarize(c,p);
 const d=await tx.dish.findUnique({where:{id:newId},include:{restaurant:true}});
 if(!d||!d.restaurant.isOpen||d.restaurant.city!==p.city||!compatible(d,p))return fail('UNAVAILABLE','Replacement is unavailable or incompatible');
 const others=c.items.filter(i=>i.dishId!==oldId);
 if(others.some(i=>i.dish.restaurantId!==d.restaurantId))return fail('RESTAURANT','Cart contains items from another restaurant');
 const existing=others.find(i=>i.dishId===newId),quantity=(existing?.quantity??0)+old.quantity;
 if(quantity>20)return fail('QUANTITY','Maximum quantity is 20');
 await tx.cartItem.delete({where:{id:old.id}});
 await tx.cartItem.upsert({where:{cartId_dishId:{cartId:c.id,dishId:newId}},create:{cartId:c.id,dishId:newId,quantity},update:{quantity}});
 const updated=summarize(await cart(id,tx),p);
 if(!updated.valid||(budgetLimit!==undefined&&updated.total>budgetLimit*100))return fail('BUDGET','Cart exceeds budget or violates restrictions');
 await tx.cart.update({where:{id:c.id},data:{version:{increment:1}}});
 await tx.orderConfirmation.updateMany({where:{userId:id,consumed:false},data:{consumed:true}});
 return summarize(await cart(id,tx),p);
});}
export async function preview(id:string,budgetLimit?:number,conversationId?:string){return locked(id,async tx=>{
 const c=await cart(id,tx),p=await profile(id,tx),s=summarize(c,p);
 if(budgetLimit!==undefined&&s.total>budgetLimit*100)fail('BUDGET','Cart exceeds the requested budget');
 if(!c.items.length||!s.valid)fail('INVALID_CART','Cart is empty or violates current requirements');
 const conf=await tx.orderConfirmation.create({data:{userId:id,conversationId,fingerprint:fingerprint(c,p),total:s.total,expiresAt:new Date(Date.now()+Number(process.env.CONFIRMATION_TTL_SECONDS??300)*1000)}});
 return {confirmation_id:conf.id,expires_at:conf.expiresAt,cart:s,additional_confirmation_required:s.total>200000};
})}
export async function approveHighValue(id:string,confirmation:string){return locked(id,async tx=>{
 const conf=await tx.orderConfirmation.findUnique({where:{id:confirmation}});
 if(!conf||conf.userId!==id||conf.consumed||conf.expiresAt.getTime()<Date.now())return fail('CONFIRMATION','Invalid confirmation',409);
 const c=await cart(id,tx),p=await profile(id,tx),s=summarize(c,p);
 if(!s.valid||conf.fingerprint!==fingerprint(c,p)||conf.total!==s.total||s.total<=200000)fail('STALE','Preview again',409);
 await tx.orderConfirmation.update({where:{id:confirmation},data:{highValueApproved:true}});
 return {approved:true};
})}
export async function place(id:string,confirmation:string,budgetLimit?:number,conversationId?:string){return locked(id,async tx=>{
 const conf=await tx.orderConfirmation.findUnique({where:{id:confirmation}});
 if(!conf||conf.userId!==id||conf.consumed||conf.expiresAt.getTime()<Date.now())return fail('CONFIRMATION','Invalid, expired or consumed confirmation',409);
 if(conversationId!==undefined&&conf.conversationId!==conversationId)return fail('CONFIRMATION','Confirmation belongs to another conversation',409);
 const c=await cart(id,tx),p=await profile(id,tx),s=summarize(c,p);
 if(budgetLimit!==undefined&&s.total>budgetLimit*100)fail('BUDGET','Cart exceeds the requested budget');
 if(!c.items.length||!s.valid||conf.fingerprint!==fingerprint(c,p)||conf.total!==s.total)fail('STALE','Cart or preferences changed; preview again',409);
 if(s.total>200000&&!conf.highValueApproved)fail('EXTRA_CONFIRMATION','Additional explicit confirmation required');
 const order=await tx.order.create({data:{userId:id,confirmationId:conf.id,restaurantId:c.items[0].dish.restaurantId,total:s.total,items:{create:c.items.map(i=>({dishId:i.dishId,name:i.dish.name,price:i.dish.price,quantity:i.quantity}))},history:{create:{status:'PLACED'}}},include:{items:true,history:true}});
 await tx.orderConfirmation.update({where:{id:conf.id},data:{consumed:true}});
 await tx.cartItem.deleteMany({where:{cartId:c.id}});
 await tx.cart.update({where:{id:c.id},data:{version:{increment:1}}});
 return order;
})}
export async function orderFor(id:string,orderId:string){
 await tick(id);
 const order=await db.order.findFirst({where:{id:orderId,userId:id},include:{items:true,history:{orderBy:{createdAt:'asc'}}}});
 if(!order)return fail('NOT_FOUND','Order not found',404);
 const restaurant=await db.restaurant.findUnique({where:{id:order.restaurantId},select:{id:true,name:true,city:true}});
 return {...order,restaurant};
}
export async function listOrders(id:string){
 await tick(id);
 const orders=await db.order.findMany({where:{userId:id},include:{items:true},orderBy:{createdAt:'desc'},take:100});
 const restaurants=await db.restaurant.findMany({where:{id:{in:[...new Set(orders.map(o=>o.restaurantId))]}},select:{id:true,name:true,city:true}});
 const byId=new Map(restaurants.map(r=>[r.id,r]));
 return orders.map(o=>({...o,restaurant:byId.get(o.restaurantId)??null}));
}
export async function cancel(id:string,orderId:string){await tick(id);return locked(id,async tx=>{
 const changed=await tx.order.updateMany({where:{id:orderId,userId:id,status:{in:['PLACED','ACCEPTED']}},data:{status:'CANCELLED'}});
 if(!changed.count)fail('CANCEL','Order not found or no longer cancellable',409);
 await tx.orderStatusHistory.create({data:{orderId,status:'CANCELLED'}});
 return tx.order.findUnique({where:{id:orderId},include:{items:true,history:true}});
})}
export async function tick(userId?:string){
 const interval=Number(process.env.ORDER_SIMULATION_INTERVAL_SECONDS??15)*1000;
 if(!Number.isFinite(interval)||interval<1000)throw new Error('ORDER_SIMULATION_INTERVAL_SECONDS must be at least 1');
 const states=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'];
 const orders=await db.order.findMany({where:{status:{in:states.slice(0,-1)},...(userId?{userId}:{})}});
 const failures:unknown[]=[];
 for(const o of orders){
  const index=states.indexOf(o.status);
  if(Date.now()-o.createdAt.getTime()<interval*(index+1))continue;
  try{await locked(o.userId,async tx=>{
   let status=o.status;
   for(let next=index+1;next<states.length;next++){
    if(Date.now()-o.createdAt.getTime()<interval*next)break;
    const n=await tx.order.updateMany({where:{id:o.id,status},data:{status:states[next]}});
    if(!n.count)break;
    await tx.orderStatusHistory.create({data:{orderId:o.id,status:states[next]}});
    status=states[next];
   }
  })}catch(error){failures.push(error);console.error('Simulator order transition failed',JSON.stringify({orderId:o.id,...diagnostic(error)}))}
 }
 if(failures.length)throw new Error('Simulator failed to transition '+failures.length+' order(s)');
 return {scanned:orders.length};
}
export const searchSchema=z.object({city:citySchema.optional(),cuisine:z.string().optional(),query:z.string().max(200).optional(),diet:dietSchema.optional(),allergens:z.array(z.string()).optional(),max_price:z.number().positive().optional(),min_rating:z.number().min(0).max(5).optional(),max_eta:z.number().positive().optional(),spice_level:z.number().int().min(1).max(5).optional(),open:z.boolean().default(true),page:z.number().int().min(1).default(1),sort:z.enum(['rating','price','eta']).default('rating')}).strict();
export async function search(id:string|null,input:z.input<typeof searchSchema>){
 const q=searchSchema.parse(input),p=id?await profile(id):{diet:"nonveg",allergens:[] as string[],city:q.city??"Bengaluru",budget:100000,lat:null,lng:null};
 if(id && q.city && q.city!==p.city)fail('CITY','Update your profile city before searching another city',409);
 // City is filtered in the database before dish filtering.
 const restaurants=await db.restaurant.findMany({where:{city:q.city??p.city,...(q.cuisine?{cuisine:{contains:q.cuisine,mode:'insensitive'}}:{}),...(q.min_rating?{rating:{gte:q.min_rating}}:{}),...(q.open!==undefined?{isOpen:q.open}:{})},include:{dishes:{orderBy:{id:'asc'}}},orderBy:{id:'asc'}});
 const corrected=q.query?correctFoodText(q.query):'';
 const food=corrected?findFoodPhrase(corrected):undefined;
 const exactRestaurant=q.query?resolveRestaurantId(q.query):'';
 const out=restaurants.map(r=>{
  const dishes=r.dishes.filter(d=>compatible(d,p)&&d.price+2900<=p.budget*100&&compatible(d,{diet:q.diet??'nonveg',allergens:q.allergens??[]})&&
   (!q.query||(exactRestaurant===r.id)||(food?!!foodById.get(d.id)&&foodMatches(foodById.get(d.id)!,food):(d.name+' '+r.name+' '+presentationName(r.id)+' '+r.cuisine).toLowerCase().includes(q.query.toLowerCase())))&&
   (!q.max_price||d.price<=q.max_price*100)&&(!q.spice_level||d.spiceLevel===q.spice_level)&&(!q.max_eta||eta(d.prepMinutes,r,p)<=q.max_eta)).map(d=>({...d,eta:eta(d.prepMinutes,r,p)}));
  return {...r,dishes,eta:dishes.length?Math.min(...dishes.map(d=>d.eta)):0};
 }).filter(r=>r.dishes.length);
 out.sort((a,b)=>q.sort==='eta'?a.eta-b.eta:q.sort==='price'?Math.min(...a.dishes.map(d=>d.price))-Math.min(...b.dishes.map(d=>d.price)):b.rating-a.rating||a.id.localeCompare(b.id));
 return {restaurants:out.slice((q.page-1)*12,q.page*12),total:out.length,page:q.page};
}
export async function menu(id:string|null,restaurantId:string,city?:string){
 const p=id?await profile(id):{diet:"nonveg",allergens:[] as string[],lat:null,lng:null};
 const r=await db.restaurant.findUnique({where:{id:resolveRestaurantId(restaurantId)},include:{dishes:{orderBy:{id:'asc'}}}});
 if(!r || (city && r.city!==citySchema.parse(city)))return fail('NOT_FOUND','Restaurant not found in the selected city',404);
 const dishes=r.dishes.map(d=>({...d,eta:eta(d.prepMinutes,r,p),safe:compatible(d,p)}));
 return {...r,eta:dishes.length?Math.min(...dishes.map(d=>d.eta)):null,dishes};
}
