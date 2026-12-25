import {describe,it,expect,afterAll,vi} from 'vitest';
import request from 'supertest';
vi.mock('../server/provider.js',()=>({
 createProvider:()=>({
  async *stream(messages:{role:string;content?:string|null}[]){
   if(messages[0]?.content?.includes('backend has already verified')){yield {text:'Please review '};yield {text:'the matching options.'};}
   else if(messages.at(-1)?.role==='tool')yield {text:'Here is the official menu.'};
   else yield {calls:[{id:'call1',type:'function',function:{name:'get_menu',arguments:JSON.stringify({restaurant_id:'Dakshin Kitchen'})}}]};
  }
 })
}));
import {app} from '../server/app.js';
import {db} from '../server/core.js';
const events=(s:string)=>s.split('\n\n').filter(x=>x.startsWith('data: ')).map(x=>JSON.parse(x.slice(6)));
describe('Genie MCP orchestration',()=>{
 afterAll(async()=>{await db.$disconnect()});
 it('streams verified MCP data and preserves isolated conversation context',async()=>{
  const user=await request(app).post('/api/eval/token').send({city:'Bengaluru',diet:'nonveg',allergens:[],budget:1000});
  const auth={Authorization:'Bearer '+user.body.token};
  const first=await request(app).post('/api/chat').set(auth).send({text:'Show Dakshin Kitchen menu'});
  const e=events(first.text),id=e.find(x=>x.type==='conversation').id,tool=e.find(x=>x.type==='tool');
  expect(tool.name).toBe('get_menu');expect(tool.isError).toBe(false);
  expect(tool.result.id).toBe('R001');expect(e.some(x=>x.type==='done')).toBe(true);
  const second=await request(app).post('/api/chat').set(auth).send({text:'dosa',conversationId:id});
  expect(events(second.text).some(x=>x.type==='recommendations')).toBe(true);
  const history=await request(app).get('/api/conversations').set(auth);
  expect(history.body.find((c:any)=>c.id===id).messages).toHaveLength(4);
  const other=await request(app).post('/api/eval/token').send({city:'Bengaluru',diet:'nonveg',allergens:[],budget:1000});
  expect((await request(app).post('/api/chat').set('Authorization','Bearer '+other.body.token).send({text:'dosa',conversationId:id})).status).toBe(404);
 });
 it('requires preview and an explicit confirmation before placing an order',async()=>{
  const user=await request(app).post('/api/eval/token').send({city:'Bengaluru',diet:'nonveg',allergens:[],budget:1000});
  const auth={Authorization:'Bearer '+user.body.token};
  async function turn(text:string,id?:string){return events((await request(app).post('/api/chat').set(auth).send({text,conversationId:id})).text)}
  const search=await turn('dosa'),id=search.find(x=>x.type==='conversation').id;
  const dish=search.find(x=>x.type==='recommendations').rankedIds[0];
  expect((await turn('add '+dish,id)).some(x=>x.name==='mutate_genie_cart'&&!x.isError)).toBe(true);
  expect((await turn('place my order',id)).some(x=>x.name==='preview_order')).toBe(true);
  expect((await request(app).get('/api/orders').set(auth)).body).toHaveLength(0);
  expect((await turn('yes confirm',id)).some(x=>x.name==='place_order'&&!x.isError)).toBe(true);
  expect((await request(app).get('/api/orders').set(auth)).body).toHaveLength(1);
 });
 it('preserves allergy restrictions across turns and rejects an unsafe explicit ID',async()=>{
  const user=await request(app).post('/api/eval/token').send({city:'Mumbai',diet:'nonveg',allergens:[],budget:10000});
  const auth={Authorization:'Bearer '+user.body.token};
  const first=events((await request(app).post('/api/chat').set(auth).send({text:'no peanuts'})).text);
  const id=first.find(e=>e.type==='conversation').id;
  const unsafe=await db.dish.findFirstOrThrow({where:{allergens:{has:'peanut'},restaurant:{city:'Mumbai',isOpen:true}}});
  const second=events((await request(app).post('/api/chat').set(auth).send({text:'add '+unsafe.id,conversationId:id})).text);
  expect(second.some(e=>e.type==='error')).toBe(true);
  expect((await request(app).get('/api/cart').set(auth)).body.items).toHaveLength(0);
 });
 it('replaces a selected cart item atomically',async()=>{
  const user=await request(app).post('/api/eval/token').send({city:'Mumbai',diet:'nonveg',allergens:[],budget:10000});
  const auth={Authorization:'Bearer '+user.body.token};
  const dishes=await db.dish.findMany({where:{restaurant:{city:'Mumbai',isOpen:true}},take:1000,orderBy:{restaurantId:'asc'}});
  const first=dishes[0],second=dishes.find(d=>d.restaurantId===first.restaurantId&&d.id!==first.id)!;
  await request(app).post('/api/cart/items').set(auth).send({dish_id:first.id,quantity:2});
  const r=events((await request(app).post('/api/chat').set(auth).send({text:'replace '+first.id+' with '+second.id})).text);
  expect(r.some(e=>e.name==='replace_cart'&&!e.isError)).toBe(true);
  const cart=await request(app).get('/api/cart').set(auth);
  expect(cart.body.items).toHaveLength(1);expect(cart.body.items[0].dishId).toBe(second.id);expect(cart.body.items[0].quantity).toBe(2);
 });
 it('keeps offline recommendations database-grounded',async()=>{
  vi.stubEnv('GROQ_API_KEY','test-only');
  try{
   const user=await request(app).post('/api/eval/token').send({city:'Mumbai',diet:'nonveg',allergens:[],budget:10000});
   const r=events((await request(app).post('/api/chat').set('Authorization','Bearer '+user.body.token).send({text:'dosann'})).text);
   expect(r.filter(e=>e.type==='text').map(e=>e.text).join('')).toMatch(/matching options/);
   expect(r.find(e=>e.type==='recommendations').rankedIds.length).toBeGreaterThan(0);
   expect(r.some(e=>e.type==='done')).toBe(true);
  }finally{vi.unstubAllEnvs()}
 });
});
