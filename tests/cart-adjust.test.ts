import {afterAll,describe,expect,it} from 'vitest';
import request from 'supertest';
import {randomUUID} from 'node:crypto';
import {app} from '../server/app.js';
import {db} from '../server/core.js';
async function user(){
 const r=await request(app).post('/api/eval/token').send({city:'Bengaluru',diet:'nonveg',allergens:[],budget:10000});
 return {Authorization:'Bearer '+r.body.token};
}
async function adjust(auth:Record<string,string>,id:string,operation:string,requestId=randomUUID()){
 return request(app).post('/api/cart/items/'+id+'/adjust').set(auth).send({operation,requestId});
}
afterAll(()=>db.$disconnect());
describe('atomic cart adjustments',()=>{
 it('serializes rapid changes, removes at zero and invalidates previews',async()=>{
  const auth=await user(),id='D0008';
  const first=await adjust(auth,id,'increment');expect(first.body.items[0].quantity).toBe(1);
  const preview=await request(app).post('/api/orders/preview').set(auth);
  const plus=await Promise.all(Array.from({length:3},()=>adjust(auth,id,'increment')));
  expect(plus.every(r=>r.status===200)).toBe(true);
  let c=(await request(app).get('/api/cart').set(auth)).body;
  expect(c.items[0].quantity).toBe(4);expect(c.subtotal).toBe(c.items[0].dish.price*4);expect(c.total).toBe(c.subtotal+c.fee);
  expect((await request(app).post('/api/orders/place').set(auth).send({confirmation_id:preview.body.confirmation_id})).status).toBe(409);
  await Promise.all(Array.from({length:4},()=>adjust(auth,id,'decrement')));
  c=(await request(app).get('/api/cart').set(auth)).body;
  expect(c.items).toHaveLength(0);expect(c.total).toBe(0);expect(c.fee).toBe(0);
 });
 it('deduplicates retries, isolates users and removes all quantities',async()=>{
  const a=await user(),b=await user(),key=randomUUID();
  const results=await Promise.all([adjust(a,'D0008','increment',key),adjust(a,'D0008','increment',key)]);
  expect(results.every(r=>r.status===200)).toBe(true);
  expect((await request(app).get('/api/cart').set(a)).body.items[0].quantity).toBe(1);
  expect((await request(app).get('/api/cart').set(b)).body.items).toHaveLength(0);
  expect((await adjust(a,'D0008','decrement',key)).status).toBe(409);
  await adjust(a,'D0008','increment');await adjust(a,'D0008','remove');
  expect((await request(app).get('/api/cart').set(a)).body.items).toHaveLength(0);
 });
 it('keeps the cart unchanged after an invalid or conflicting adjustment',async()=>{
  const a=await user();await adjust(a,'D0008','increment');
  const bad=await adjust(a,'D9999','increment');expect(bad.status).toBe(400);
  const c=(await request(app).get('/api/cart').set(a)).body;
  expect(c.items).toHaveLength(1);expect(c.items[0].quantity).toBe(1);
 });
 it('allows reducing an invalid cart after a city change',async()=>{
  const a=await user();
  await adjust(a,'D0008','increment');await adjust(a,'D0008','increment');
  await request(app).patch('/api/profile').set(a).send({city:'Mumbai'});
  const r=await adjust(a,'D0008','decrement');
  expect(r.status).toBe(200);expect(r.body.items[0].quantity).toBe(1);expect(r.body.valid).toBe(false);
  expect((await adjust(a,'D0008','increment')).status).toBe(400);
 });
 it('reorders owned items with current validation and retry protection',async()=>{
  const a=await user(),b=await user();
  await adjust(a,'D0008','increment');
  const preview=await request(app).post('/api/orders/preview').set(a);
  const placed=await request(app).post('/api/orders/place').set(a).send({confirmation_id:preview.body.confirmation_id});
  const id=placed.body.id,key=randomUUID();
  expect((await request(app).post('/api/orders/'+id+'/reorder').set(b).send({requestId:randomUUID()})).status).toBe(404);
  for(let i=0;i<2;i++)expect((await request(app).post('/api/orders/'+id+'/reorder').set(a).send({requestId:key})).status).toBe(200);
  expect((await request(app).get('/api/cart').set(a)).body.items[0].quantity).toBe(1);
 });
});
