import {beforeAll,afterAll,afterEach,describe,it,expect,vi} from 'vitest';
import request from 'supertest';
import type {SemanticIntent} from '../server/semantic-intent.js';
const mock=vi.hoisted(()=>({intent:undefined as unknown,fail:false}));
vi.mock('../server/provider.js',()=>({
 createProvider:()=>({
  async understand(){if(mock.fail)throw new Error('Groq rate limit reached');return mock.intent},
  async *stream(){yield {text:'A streamed food-focused response.'}}
 })
}));
import {app} from '../server/app.js';
import {db,cities} from '../server/core.js';
import {semanticSchema} from '../server/semantic-intent.js';
const base:SemanticIntent={acknowledgement:'I’ll check the menu.',kind:'discovery',context:'new',food:null,occasion:null,
 style:null,diet:null,allergens:[],excluded:[],minSpice:null,maxSpice:null,maxPrice:null,action:null,quantity:null,reference:null};
const events=(s:string)=>s.split('\n\n').filter(x=>x.startsWith('data: ')).map(x=>JSON.parse(x.slice(6)));
const tokens=new Map<string,string>();
beforeAll(async()=>{
 for(const city of cities){
  const r=await request(app).post('/api/eval/token').send({city,diet:'nonveg',allergens:[],budget:10000});
  expect(r.status).toBe(201);tokens.set(city,r.body.token);
 }
},30000);
afterEach(()=>{vi.unstubAllEnvs();mock.fail=false});
afterAll(async()=>{await db.$disconnect()});
async function turn(city:string,text:string,intent:Partial<SemanticIntent>,conversationId?:string){
 vi.stubEnv('NODE_ENV','development');
 mock.intent=semanticSchema.parse({...base,...intent});
 const r=await request(app).post('/api/chat').set('Authorization','Bearer '+tokens.get(city)).send({text,conversationId});
 const e=events(r.text);
 return {e,id:e.find(x=>x.type==='conversation')?.id,dishes:e.filter(x=>x.type==='recommendations').flatMap(x=>x.restaurants.flatMap((r:any)=>r.dishes.map((d:any)=>({...d,city:r.city}))))};
}
describe('semantic routing with real database and a controlled model',()=>{
 for(const city of cities){
  it(city+' spicy vegetarian lunch uses occasion categories',async()=>{
   const {e,dishes}=await turn(city,'Spicy veg lunch under 300',{occasion:'lunch',diet:'veg',minSpice:4,maxPrice:300});
   expect(e.some(x=>x.type==='done')).toBe(true);
   for(const d of dishes){expect(d.city).toBe(city);expect(d.vegType).toBe('veg');expect(d.spiceLevel).toBeGreaterThanOrEqual(4);expect(d.price).toBeLessThanOrEqual(30000)}
  });
  it(city+' new Jain request discards temporary lunch restrictions',async()=>{
   const first=await turn(city,'Spicy veg lunch under 300',{occasion:'lunch',diet:'veg',minSpice:4,maxPrice:300});
   const second=await turn(city,'Order something Jain-friendly',{diet:'jain'},first.id);
   expect(second.dishes.length).toBeGreaterThan(0);
   for(const d of second.dishes){expect(d.jainFriendly).toBe(true);expect(d.vegType).toBe('veg');expect(d.city).toBe(city)}
   const state=await db.toolExecution.findFirstOrThrow({where:{name:'__genie_state',message:{conversationId:first.id}},orderBy:{createdAt:'desc'}});
   expect((state.result as any).search).not.toHaveProperty('maxPrice');
   expect((state.result as any).search).not.toHaveProperty('minSpice');
   expect((state.result as any).search).not.toHaveProperty('occasion');
  });
  it(city+' specific dosa is strict',async()=>{
   const {dishes}=await turn(city,'Dosann',{food:'dosa'});
   for(const d of dishes)expect(d.name).toMatch(/dosa/i);
  });
  it(city+' Jain meals use both filters',async()=>{
   const {dishes}=await turn(city,'Jain-friendly meals',{food:'meals',diet:'jain'});
   for(const d of dishes){expect(d.jainFriendly).toBe(true);expect(d.name).toMatch(/thali/i)}
  });
  it(city+' refinement preserves the requested food and budget',async()=>{
   const first=await turn(city,'Show me dosa',{food:'dosa'});
   const second=await turn(city,'Under 300',{kind:'refinement',context:'refine',maxPrice:300},first.id);
   for(const d of second.dishes){expect(d.name).toMatch(/dosa/i);expect(d.price).toBeLessThanOrEqual(30000)}
  });
  it(city+' replacement changes the food category',async()=>{
   const first=await turn(city,'Show me dosa under 100',{food:'dosa',maxPrice:100});
   const second=await turn(city,'Now show me biryani',{food:'biryani'},first.id);
   for(const d of second.dishes)expect(d.name).toMatch(/biryani/i);
  });
 }
 for(const query of ['What is Jain food?','What is dosa?','How is biryani prepared?','Is paneer dairy?','Difference between dosa and idli?']){
  it('answers without catalogue tools: '+query,async()=>{
   const {e}=await turn('Bengaluru',query,{kind:'question'});
   expect(e.some(x=>x.type==='text')).toBe(true);expect(e.some(x=>x.type==='tool')).toBe(false);
  });
 }
 for(const query of ['Write a Python function','Explain operating systems','Write Java code','Explain cryptocurrency']){
  it('routes unrelated request without tools: '+query,async()=>{
   const {e}=await turn('Bengaluru',query,{kind:'unrelated'});
   expect(e.some(x=>x.type==='tool')).toBe(false);expect(e.some(x=>x.type==='done')).toBe(true);
  });
 }
 it('reports provider failure without fabricating a response',async()=>{
  mock.fail=true;const {e}=await turn('Bengaluru','Jain food',{diet:'jain'});
  expect(e.find(x=>x.type==='error').message).toMatch(/rate limit/i);
  expect(e.some(x=>x.type==='recommendations'||x.type==='text')).toBe(false);
 });
});
