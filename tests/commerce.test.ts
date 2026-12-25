import {describe,it,expect,afterAll,beforeAll} from 'vitest';
import request from 'supertest';
import {app} from '../server/app.js';
import {db,preview,place,changeCart,approveHighValue,tick} from '../server/core.js';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type {Server} from 'node:http';
import {randomUUID} from 'node:crypto';
let token:string,other:string,userId:string,server:Server,port:number,dishId:string;
const auth=(t=token)=>({Authorization:'Bearer '+t});
async function evalUser(budget=5000){
 const r=await request(app).post('/api/eval/token').send({diet:'veg',allergens:['peanuts'],city:'Bengaluru',budget});
 expect(r.status).toBe(201);return r.body.token as string;
}
beforeAll(async()=>{
 token=await evalUser();other=await evalUser();
 const p=await request(app).get('/api/profile').set(auth());userId=p.body.userId;
 const d=await db.dish.findFirstOrThrow({where:{vegType:'veg',allergensKnown:true,available:true,restaurant:{city:'Bengaluru',isOpen:true},NOT:{allergens:{has:'peanut'}}}});
 dishId=d.id;
 server=app.listen(0);await new Promise<void>(r=>server.once('listening',r));port=(server.address() as {port:number}).port;
});
afterAll(async()=>{await new Promise<void>(r=>server.close(()=>r()));await db.$disconnect()});
describe('commerce and remote MCP',()=>{
 it('validates registration, login and sessions',async()=>{
  const email=randomUUID()+'@example.com';
  const r=await request(app).post('/api/auth/register').send({name:'Test User',email,password:'test-password-123'});
  expect(r.status).toBe(201);
  expect((await request(app).post('/api/auth/login').send({email,password:'incorrect'})).status).toBe(401);
  expect((await request(app).post('/api/auth/login').send({email,password:'test-password-123'})).status).toBe(200);
  expect((await request(app).get('/api/cart').set('Authorization','Bearer invalid')).status).toBe(401);
  await request(app).post('/api/auth/logout').set(auth(r.body.token));
  expect((await request(app).get('/api/cart').set(auth(r.body.token))).status).toBe(401);
 });
 it('isolates evaluation users and validates inputs',async()=>{
  const p=await request(app).get('/api/profile').set(auth());
  const q=await request(app).get('/api/profile').set(auth(other));
  expect(p.body.userId).not.toBe(q.body.userId);expect(p.body.allergens).toEqual(['peanuts']);
  expect((await request(app).post('/api/eval/token').send({diet:'invalid'})).status).toBe(400);
 });
 it('rejects unsafe, closed, oversized and over-budget cart mutations',async()=>{
  const bad=await db.dish.findFirstOrThrow({where:{vegType:'nonveg',restaurant:{city:'Bengaluru',isOpen:true}}});
  const closed=await db.dish.findFirstOrThrow({where:{restaurant:{city:'Bengaluru',isOpen:false}}});
  for(const id of [bad.id,closed.id])expect((await request(app).post('/api/cart/items').set(auth()).send({dish_id:id,quantity:1})).status).toBe(400);
  expect((await request(app).post('/api/cart/items').set(auth()).send({dish_id:dishId,quantity:21})).status).toBe(400);
  const low=await evalUser(1);
  expect((await request(app).post('/api/cart/items').set(auth(low)).send({dish_id:dishId,quantity:1})).status).toBe(400);
 });
 it('validates confirmation ownership, expiry, cart changes and duplicate placement',async()=>{
  await changeCart(userId,dishId,1);
  const a=await preview(userId);
  expect((await request(app).post('/api/orders/place').set(auth(other)).send({confirmation_id:a.confirmation_id})).status).toBe(409);
  await changeCart(userId,dishId,2,'set');
  await expect(place(userId,a.confirmation_id)).rejects.toThrow();
  const b=await preview(userId);
  await db.orderConfirmation.update({where:{id:b.confirmation_id},data:{expiresAt:new Date(0)}});
  await expect(place(userId,b.confirmation_id)).rejects.toThrow();
  const c=await preview(userId);
  const results=await Promise.allSettled([place(userId,c.confirmation_id),place(userId,c.confirmation_id)]);
  expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(1);
  const order=results.find(x=>x.status==='fulfilled') as PromiseFulfilledResult<any>;
  expect((await request(app).get('/api/orders/'+order.value.id).set(auth(other))).status).toBe(404);
  expect((await request(app).post('/api/orders/'+order.value.id+'/cancel').set(auth(other))).status).toBe(409);
  expect((await request(app).post('/api/orders/'+order.value.id+'/cancel').set(auth())).body.status).toBe('CANCELLED');
  await tick();
 });
 it('invalidates previews after profile changes and requires separate high-value approval',async()=>{
  await changeCart(userId,dishId,10);
  const a=await preview(userId);
  await request(app).patch('/api/profile').set(auth()).send({budget:9000});
  await expect(place(userId,a.confirmation_id)).rejects.toThrow();
  const b=await preview(userId);
  expect(b.additional_confirmation_required).toBe(true);
  if(b.additional_confirmation_required){
   await expect(place(userId,b.confirmation_id)).rejects.toThrow();
   await approveHighValue(userId,b.confirmation_id);
  }
  const o=await place(userId,b.confirmation_id);expect(o.total).toBe(b.cart.total);
 });
 it('initializes remote MCP, discovers mandatory tools and executes with user authorization',async()=>{
  const client=new Client({name:'test',version:'1'});
  const transport=new StreamableHTTPClientTransport(new URL('http://127.0.0.1:'+port+'/mcp'),{requestInit:{headers:auth()}});
  await client.connect(transport);
  const tools=await client.listTools();
  for(const name of ['search_restaurants','get_menu','add_to_cart','view_cart','preview_order','place_order','track_order','cancel_order'])expect(tools.tools.some(t=>t.name===name)).toBe(true);
  const result=await client.callTool({name:'view_cart',arguments:{}});
  expect(result.isError).not.toBe(true);
  const unsafe=await client.callTool({name:'place_order',arguments:{confirmation_id:randomUUID()}});
  expect(unsafe.isError).toBe(true);
  const search=await client.callTool({name:'search_restaurants',arguments:{city:'Bengaluru',max_price:500}});
  expect(search.isError).not.toBe(true);
  const added=await client.callTool({name:'add_to_cart',arguments:{dish_id:dishId,quantity:1}});
  expect(added.isError).not.toBe(true);
  const bad=await db.dish.findFirstOrThrow({where:{vegType:'nonveg',restaurant:{city:'Bengaluru',isOpen:true}}});
  const rejected=await client.callTool({name:'add_to_cart',arguments:{dish_id:bad.id,quantity:1}});
  expect(rejected.isError).toBe(true);
  const menu=await client.callTool({name:'get_menu',arguments:{restaurant_id:'R001'}});
  expect(menu.isError).not.toBe(true);
  const injected=await client.callTool({name:'get_menu',arguments:{restaurant_id:'R023'}});
  expect(injected.isError).not.toBe(true);
  const previewResult=await client.callTool({name:'preview_order',arguments:{}});
  expect(previewResult.isError).not.toBe(true);
  const confirmation=(previewResult.structuredContent as {data:{confirmation_id:string}}).data.confirmation_id;
  const placed=await client.callTool({name:'place_order',arguments:{confirmation_id:confirmation}});
  expect(placed.isError).not.toBe(true);
  const orderId=(placed.structuredContent as {data:{id:string}}).data.id;
  expect((await client.callTool({name:'track_order',arguments:{order_id:orderId}})).isError).not.toBe(true);
  expect((await client.callTool({name:'cancel_order',arguments:{order_id:orderId}})).isError).not.toBe(true);
  await client.close();
 });
 it('advances persisted lifecycle and never advances cancelled orders',async()=>{
  const t=await evalUser();const p=await request(app).get('/api/profile').set(auth(t));
  await changeCart(p.body.userId,dishId,1);const c=await preview(p.body.userId);const o=await place(p.body.userId,c.confirmation_id);
  await db.order.update({where:{id:o.id},data:{createdAt:new Date(Date.now()-3600000)}});
  for(let i=0;i<5;i++)await tick();
  const final=await request(app).get('/api/orders/'+o.id).set(auth(t));
  expect(final.body.status).toBe('DELIVERED');expect(final.body.history).toHaveLength(5);
  await tick();expect((await request(app).get('/api/orders/'+o.id).set(auth(t))).body.history).toHaveLength(5);
 });
 it('runs ten consecutive simulator ticks through the real lifecycle',async()=>{
  const previous=process.env.ORDER_SIMULATION_INTERVAL_SECONDS;
  process.env.ORDER_SIMULATION_INTERVAL_SECONDS='1';
  try{
   const t=await evalUser(),p=await request(app).get('/api/profile').set(auth(t));
   await changeCart(p.body.userId,dishId,1);const c=await preview(p.body.userId);
   const order=await place(p.body.userId,c.confirmation_id);
   for(let i=0;i<10;i++){await new Promise(resolve=>setTimeout(resolve,1050));await tick()}
   const final=await request(app).get('/api/orders/'+order.id).set(auth(t));
   expect(final.body.status).toBe('DELIVERED');
   expect(final.body.history.map((h:{status:string})=>h.status)).toEqual(['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED']);
  }finally{
   if(previous===undefined)delete process.env.ORDER_SIMULATION_INTERVAL_SECONDS;
   else process.env.ORDER_SIMULATION_INTERVAL_SECONDS=previous;
  }
 },20000);
});
