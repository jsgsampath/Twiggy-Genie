import {performance} from 'node:perf_hooks';
import {writeFile,mkdir} from 'node:fs/promises';
await mkdir('reports',{recursive:true});
process.env.NODE_ENV='test';
process.env.GROQ_API_KEY='';
const {app}=await import('../server/app.js');
const {db,changeCart,preview,place}=await import('../server/core.js');
const {interpretFood}=await import('../server/food-intent.js');
const {searchFood}=await import('../server/food-service.js');
const {createTools}=await import('../server/mcp.js');
const {Client}=await import('@modelcontextprotocol/sdk/client/index.js');
const {InMemoryTransport}=await import('@modelcontextprotocol/sdk/inMemory.js');
const {default:request}=await import('supertest');
type Sample={ms:number;errors:number};
const results:Record<string,{samples:number;medianMs:number;p95Ms:number;errors:number}>={};
async function measure(name:string,fn:()=>Promise<unknown>|unknown){
 const samples:Sample[]=[];
 for(let i=0;i<20;i++){
  const start=performance.now();let errors=0;
  try{await fn()}catch{errors++}
  samples.push({ms:performance.now()-start,errors});
 }
 const times=samples.map(s=>s.ms).sort((a,b)=>a-b);
 results[name]={samples:times.length,medianMs:+((times[9]+times[10])/2).toFixed(2),
  p95Ms:+times[18].toFixed(2),errors:samples.reduce((n,s)=>n+s.errors,0)};
}
const auth=await request(app).post('/api/eval/token').send({city:'Mumbai',diet:'nonveg',allergens:[],budget:10000});
if(auth.status!==201)throw new Error('Cannot create local benchmark user');
const token=auth.body.token as string;
const user=await db.user.findFirstOrThrow({where:{email:{endsWith:'@eval.invalid'}},orderBy:{createdAt:'desc'}});
const state=interpretFood('dosa').state;
await measure('databaseDishQuery',()=>db.dish.findMany({where:{restaurant:{city:'Mumbai',isOpen:true}},take:100,include:{restaurant:true}}));
await measure('intentParsing',()=>interpretFood('chiken biryani under 250 without peanuts'));
await measure('strictSearch',()=>searchFood(user.id,state));
const client=new Client({name:'benchmark',version:'1'}),server=createTools(user.id);
const [a,b]=InMemoryTransport.createLinkedPair();await server.connect(b);await client.connect(a);
await measure('mcpViewCart',()=>client.callTool({name:'view_cart',arguments:{}}));
async function chat(text:string,id?:string){
 const res=await request(app).post('/api/chat').set('Authorization','Bearer '+token).send({text,conversationId:id});
 const events=res.text.split('\n\n').filter(s=>s.startsWith('data: ')).map(s=>JSON.parse(s.slice(6)));
 if(res.status!==200||events.some(e=>e.type==='error')||!events.some(e=>e.type==='done'))throw new Error('Chat failed');
 return events.find(e=>e.type==='conversation')?.id as string;
}
for(const [name,text] of Object.entries({exact:'dosa',typo:'dosann',combined:'veg biryani under 250',restaurant:'show menu from '+(await searchFood(user.id,state)).restaurants[0].id,cart:'show my cart'}))
 await measure('chat_'+name,()=>chat(text));
await measure('multiTurn',async()=>{const id=await chat('dosa');await chat('cheapest one',id)});
const result=await searchFood(user.id,state);
const dish=result.restaurants[0].dishes[0];
await changeCart(user.id,dish.id,1);const p=await preview(user.id);const order=await place(user.id,p.confirmation_id);
await measure('mcpTrackOrder',()=>client.callTool({name:'track_order',arguments:{order_id:order.id}}));
const http=app.listen(0,'127.0.0.1');
await new Promise<void>(resolve=>http.once('listening',resolve));
const port=(http.address() as {port:number}).port;
const firstText:number[]=[],httpTotal:number[]=[],toolMs:number[]=[];
for(let i=0;i<20;i++){
 const start=performance.now();
 const r=await fetch('http://127.0.0.1:'+port+'/api/chat',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({text:'dosann'})});
 if(!r.ok||!r.body)throw new Error('Local HTTP benchmark failed');
 const reader=r.body.getReader(),decoder=new TextDecoder();let buf='',seen=false;
 while(true){
  const {done,value}=await reader.read();if(done)break;
  buf+=decoder.decode(value,{stream:true});let end:number;
  while((end=buf.indexOf('\n\n'))>=0){
   const block=buf.slice(0,end);buf=buf.slice(end+2);
   if(!block.startsWith('data: '))continue;
   const e=JSON.parse(block.slice(6));
   if(e.type==='text'&&!seen){seen=true;firstText.push(performance.now()-start)}
   if(e.type==='tool')toolMs.push(e.latencyMs);
  }
 }
 if(!seen)throw new Error('No text streamed');
 httpTotal.push(performance.now()-start);
}
function percentiles(a:number[]){
 a.sort((x,y)=>x-y);return {samples:a.length,medianMs:+((a[9]+a[10])/2).toFixed(2),p95Ms:+a[18].toFixed(2)};
}
await new Promise<void>(resolve=>http.close(()=>resolve()));
await client.close();await server.close();await db.$disconnect();
await writeFile('reports/genie-performance.json',JSON.stringify({mode:'Local PostgreSQL and in-process HTTP; Groq disabled',results,
 localHttpFirstText:percentiles(firstText),localHttpTotal:percentiles(httpTotal),mcpToolEventLatency:percentiles(toolMs),
 groqInferenceMs:null,groqTimeToFirstTokenMs:null},null,2)+'\n');
console.log(JSON.stringify(results,null,2));
