import {describe,it,expect,vi,afterEach,afterAll} from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {randomUUID} from 'node:crypto';
import {semanticSchema,type SemanticIntent} from '../server/semantic-intent.js';
const model=vi.hoisted(()=>({value:{} as unknown}));
vi.mock('../server/provider.js',()=>({createProvider:()=>({async understand(){return model.value},async *stream(){yield {text:'Food answer.'}}})}));
import {app} from '../server/app.js';
import {db,compatible,eta,profile} from '../server/core.js';
const base:SemanticIntent={acknowledgement:'',kind:'action',context:'new',food:null,occasion:null,style:null,diet:null,
 allergens:[],excluded:[],minSpice:null,maxSpice:null,maxPrice:null,action:null,quantity:null,reference:null};
const events=(s:string)=>s.split('\n\n').filter(x=>x.startsWith('data: ')).map(x=>JSON.parse(x.slice(6)));
async function user(city='Bengaluru'){
 const u=await db.user.create({data:{name:'Ordering test',email:randomUUID()+'@example.test',passwordHash:'test',
  profile:{create:{city,budget:10000}},cart:{create:{}}}});
 const token=jwt.sign({v:0},process.env.JWT_SECRET!,{subject:u.id,issuer:'twiggy-genie',expiresIn:'1h'});
 return {id:u.id,auth:'Bearer '+token};
}
async function turn(auth:string,text:string,intent:Partial<SemanticIntent>,conversationId?:string,requestId=randomUUID()){
 vi.stubEnv('NODE_ENV','development');model.value=semanticSchema.parse({...base,...intent});
 const r=await request(app).post('/api/chat').set('Authorization',auth).send({text,conversationId,requestId});
 const e=events(r.text);return {e,id:e.find(x=>x.type==='conversation')?.id};
}
const cart=async(auth:string)=>(await request(app).get('/api/cart').set('Authorization',auth)).body;
const tools=(e:any[])=>e.filter(x=>x.type==='tool').map(x=>x.name);
afterEach(()=>vi.unstubAllEnvs());
afterAll(async()=>{await db.$disconnect()});
const orders:[string,string,number,'order_food'|'add_food'][]=[
 ['Order me one masala dosa','Masala Dosa',1,'order_food'],
 ['Order one rava upma for me','Rava Upma',1,'order_food'],
 ['Order two masala dosas','Masala Dosa',2,'order_food'],
 ['Order masala dosa','Masala Dosa',1,'order_food'],
 ['One masala dosa please','Masala Dosa',1,'order_food'],
 ['Add two idlis','Idli',2,'add_food'],
 ['Order two chicken biryanis','Chicken Biryani',2,'order_food'],
 ['Order me one dosann','Dosa',1,'order_food'],
 ['Order the cheapest masala dosa','Masala Dosa',1,'order_food'],
 ['Order the highest-rated dosa','Dosa',1,'order_food'],
 ['Order two dosas and one rava upma','Dosa',2,'order_food']
];
describe('automatic ordering with real database and controlled semantic model',()=>{
 for(const quoted of [false,true])it('recovers the combined restriction request'+(quoted?' with quotes':''),async()=>{
  const u=await user(),query="Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian.";
  const intent:Partial<SemanticIntent>={action:'order_food',diet:'veg',excluded:['peanuts'],maxPrice:300,maxEta:30,
   items:[{dishName:'food',quantity:1}]};
  const p=await profile(u.id);
  const rows=await db.dish.findMany({include:{restaurant:true}});
  const eligible=rows.filter(d=>d.restaurant.city===p.city&&d.restaurant.isOpen&&compatible(d,p)&&
   compatible(d,{diet:'veg',allergens:['peanut']})&&d.price+2900<=30000&&d.spiceLevel>=4&&eta(d.prepMinutes,d.restaurant,p)<=30);
  const first=await turn(u.auth,quoted?'"'+query+'"':query,intent);
  expect(first.e.some(x=>x.type==='error')).toBe(false);
  expect(first.e.some(x=>x.type==='done')).toBe(true);
  if(eligible.length){
   const c=await cart(u.auth);expect(eligible.some(d=>d.id===c.items[0].dishId)).toBe(true);
   expect(first.e.some(x=>x.type==='order_preview')).toBe(true);
  }else{
   expect((await cart(u.auth)).items).toHaveLength(0);
   expect(first.e.find(x=>x.name==='resolve_order_food').result.matched).toBe(false);
   const recovery=first.e.find(x=>x.name==='inspect_order_recovery').result;
   expect(recovery.counts.eta).toBe(0);
   expect(recovery.alternatives.length).toBeGreaterThan(0);
   const selected=await turn(u.auth,'Choose option 1',{kind:'conversation'},first.id);
   expect(selected.e.some(x=>x.type==='order_preview')).toBe(true);
   expect((await cart(u.auth)).items).toHaveLength(1);
  }
  expect(await db.order.count({where:{userId:u.id}})).toBe(0);
 });
 for(const [text,dishName,quantity,action] of orders)it(text,async()=>{
  const u=await user(dishName==='Chicken Biryani'?'Hyderabad':'Bengaluru'),items=[{dishName,quantity},...(text.includes('and one')?[{dishName:'Rava Upma',quantity:1}]:[])];
  const selection=text.includes('cheapest')?'price':text.includes('highest')?'rating':'default';
  const {e}=await turn(u.auth,text,{action,items,selection});
  expect(e.filter(x=>x.type==='error')).toEqual([]);
  expect(tools(e)).toEqual(['resolve_order_food','add_genie_items',...(action==='order_food'?['preview_order']:[])]);
  const c=await cart(u.auth);expect(c.items.length).toBe(items.length);
  expect(c.items.reduce((s:number,i:any)=>s+i.quantity,0)).toBe(items.reduce((s,i)=>s+i.quantity,0));
  expect(new Set(c.items.map((i:any)=>i.dish.restaurantId)).size).toBe(1);
  expect(await db.order.count({where:{userId:u.id}})).toBe(0);
  if(action==='order_food'){
   const p=e.find(x=>x.type==='order_preview').preview;
   const conf=await db.orderConfirmation.findUniqueOrThrow({where:{id:p.confirmation_id}});
   expect(conf.userId).toBe(u.id);expect(conf.total).toBe(c.total);expect(conf.conversationId).toBeTruthy();
  }
  if(selection!=='default'){
   const chosen=c.items[0].dish;
   const candidates=await db.dish.findMany({where:{available:true,restaurant:{city:'Bengaluru',isOpen:true}}});
   const matching=candidates.filter(d=>dishName==='Masala Dosa'?/^Masala Dosa(?: \(|$)/i.test(d.name):/dosa/i.test(d.name));
   if(selection==='price')expect(chosen.price).toBe(Math.min(...matching.map(d=>d.price)));
   else expect(chosen.rating).toBe(Math.max(...matching.map(d=>d.rating)));
  }
 });
 it('references, preview, cancellation and confirmation operate on the actual cart',async()=>{
  const u=await user();
  const first=await turn(u.auth,'Order me one masala dosa',{action:'order_food',items:[{dishName:'Masala Dosa',quantity:1}]});
  const set=await turn(u.auth,'Make it three',{action:'set',quantity:3},first.id);
  expect((await cart(u.auth)).items[0].quantity).toBe(3);
  await turn(u.auth,'Add one more',{action:'add',quantity:1},first.id);
  expect((await cart(u.auth)).items[0].quantity).toBe(4);
  await turn(u.auth,'Remove one',{action:'remove',quantity:1},first.id);
  expect((await cart(u.auth)).items[0].quantity).toBe(3);
  expect(tools((await turn(u.auth,'Show my cart',{action:'cart'},first.id)).e)).toContain('view_cart');
  const preview=await turn(u.auth,'Place my order',{action:'preview'},first.id);
  const pending=preview.e.find(x=>x.type==='order_preview').preview;
  await turn(u.auth,"No, don't order",{kind:'conversation'},first.id);
  expect((await db.orderConfirmation.findUniqueOrThrow({where:{id:pending.confirmation_id}})).consumed).toBe(true);
  await turn(u.auth,'Yes, confirm',{action:'confirm'},first.id);
  expect(await db.order.count({where:{userId:u.id}})).toBe(0);
  await turn(u.auth,'Place my order',{action:'preview'},first.id);
  const placed=await turn(u.auth,'Yes, confirm',{action:'confirm'},first.id);
  expect(placed.e.some(x=>x.type==='order')).toBe(true);
  expect(await db.order.count({where:{userId:u.id}})).toBe(1);
  expect((await cart(u.auth)).items).toHaveLength(0);
  expect(tools((await turn(u.auth,'Track my order',{action:'track'},first.id)).e)).toContain('track_order');
  expect(tools((await turn(u.auth,'Cancel my order',{action:'cancel'},first.id)).e)).toContain('cancel_order');
  expect(set.id).toBe(first.id);
 });
 it('retries and concurrent submissions add only once',async()=>{
  const u=await user(),key=randomUUID(),intent:Partial<SemanticIntent>={action:'order_food',items:[{dishName:'Masala Dosa',quantity:2}]};
  const first=await turn(u.auth,'Order two masala dosas',intent,undefined,key);
  await turn(u.auth,'Order two masala dosas',intent,first.id,key);
  expect((await cart(u.auth)).items[0].quantity).toBe(2);
  expect(await db.genieAction.count({where:{userId:u.id}})).toBe(1);
  const p=first.e.find(x=>x.type==='order_preview').preview;
  const results=await Promise.all([1,2].map(()=>request(app).post('/api/orders/place').set('Authorization',u.auth).send({confirmation_id:p.confirmation_id})));
  expect(results.filter(r=>r.status===200)).toHaveLength(1);
  expect(await db.order.count({where:{userId:u.id}})).toBe(1);
 });
 it('does not substitute unavailable dishes or mix restaurants',async()=>{
  const u=await user();
  const fail=await turn(u.auth,'Order a sushi',{action:'order_food',items:[{dishName:'Sushi',quantity:1}]});
  expect(fail.e.find(x=>x.name==='resolve_order_food')?.result.matched).toBe(false);
  expect(fail.e.some(x=>x.type==='order_preview')).toBe(false);expect((await cart(u.auth)).items).toHaveLength(0);
  await turn(u.auth,'Order masala dosa',{action:'order_food',items:[{dishName:'Masala Dosa',quantity:1}]});
  const c=await cart(u.auth),other=await db.restaurant.findFirst({where:{city:'Bengaluru',isOpen:true,id:{not:c.items[0].dish.restaurantId},dishes:{some:{name:{startsWith:'Rava Upma'}}}}});
  expect(other).toBeTruthy();
  const conflict=await turn(u.auth,'Order rava upma from '+other!.id,{action:'order_food',restaurant:other!.id,items:[{dishName:'Rava Upma',quantity:1}]});
  expect(conflict.e.some(x=>x.type==='error')).toBe(true);expect((await cart(u.auth)).items).toHaveLength(1);
 });
 it('rejects closed restaurants and profile allergens',async()=>{
  const u=await user(),closed=await db.restaurant.findFirstOrThrow({where:{city:'Bengaluru',isOpen:false}});
  const a=await turn(u.auth,'Order masala dosa from '+closed.id,{action:'order_food',restaurant:closed.id,items:[{dishName:'Masala Dosa',quantity:1}]});
  expect(a.e.some(x=>x.type==='order_preview')).toBe(false);expect((await cart(u.auth)).items).toHaveLength(0);
  expect(a.e.find(x=>x.name==='inspect_order_recovery')?.result.alternatives).toEqual([]);
  await db.profile.update({where:{userId:u.id},data:{allergens:['peanut']}});
  const d=await db.dish.findFirstOrThrow({where:{allergens:{has:'peanut'},restaurant:{city:'Bengaluru',isOpen:true}}});
  const b=await turn(u.auth,'Order '+d.name,{action:'order_food',items:[{dishName:d.name,quantity:1}],restaurant:d.restaurantId});
  expect(b.e.some(x=>x.type==='order_preview')).toBe(false);expect((await cart(u.auth)).items).toHaveLength(0);
 });
 it('discovery and unrelated requests never mutate the cart',async()=>{
  const u=await user();
  await turn(u.auth,'Show me masala dosa',{kind:'discovery',food:'masala dosa'});
  await turn(u.auth,'Write a Python function',{kind:'unrelated'});
  expect((await cart(u.auth)).items).toHaveLength(0);
 });
 it('selects a verified Jain item for a delegated broad order',async()=>{
  const u=await user();
  const r=await turn(u.auth,'Order something Jain-friendly',{action:'order_food',diet:'jain',items:[{dishName:'food',quantity:1}]});
  expect(r.e.some(x=>x.type==='order_preview')).toBe(true);
  const c=await cart(u.auth);expect(c.items[0].dish.jainFriendly).toBe(true);expect(c.items[0].dish.vegType).toBe('veg');
 });
 it('requires two confirmations for high-value orders',async()=>{
  const u=await user();
  const r=await turn(u.auth,'Order ten masala dosas',{action:'order_food',items:[{dishName:'Masala Dosa',quantity:10}]});
  expect(r.e.find(x=>x.type==='order_preview').preview.additional_confirmation_required).toBe(true);
  await turn(u.auth,'Yes, confirm',{action:'confirm'},r.id);
  expect(await db.order.count({where:{userId:u.id}})).toBe(0);
  await turn(u.auth,'Yes, confirm',{action:'confirm'},r.id);
  expect(await db.order.count({where:{userId:u.id}})).toBe(1);
 });
 it('rejects a preview after an external cart change',async()=>{
  const u=await user();
  const r=await turn(u.auth,'Order one masala dosa',{action:'order_food',items:[{dishName:'Masala Dosa',quantity:1}]});
  const c=await cart(u.auth);
  await request(app).patch('/api/cart/items/'+c.items[0].dishId).set('Authorization',u.auth).send({quantity:2});
  const confirmation=await turn(u.auth,'Yes, confirm',{action:'confirm'},r.id);
  expect(confirmation.e.some(x=>x.type==='order')).toBe(false);
  expect(await db.order.count({where:{userId:u.id}})).toBe(0);
 });
 it('answers cart quantities from the database after a manual adjustment',async()=>{
  const u=await user();
  const r=await turn(u.auth,'Add two masala dosas',{action:'add_food',items:[{dishName:'Masala Dosa',quantity:2}]});
  const c=await cart(u.auth);
  await request(app).post('/api/cart/items/'+c.items[0].dishId+'/adjust').set('Authorization',u.auth)
   .send({operation:'increment',requestId:randomUUID()});
  const answer=await turn(u.auth,'How many dosas are in my cart?',{action:'cart'},r.id);
  expect(answer.e.filter(x=>x.type==='text').map(x=>x.text).join('')).toContain('3 dosa');
  expect(answer.e.some(x=>x.type==='cart')).toBe(true);
 });
});
