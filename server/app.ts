import path from 'node:path';
import {existsSync} from 'node:fs';
import express, {type Request,type Response,type NextFunction} from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID,randomBytes,createHash } from 'node:crypto';
import { z } from 'zod';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import * as c from './core.js';
import {createTools} from './mcp.js';
import {chat} from './agent.js';
export function secret(){return process.env.JWT_SECRET??c.fail('CONFIG','JWT_SECRET is required',503)}
function token(id:string,version:number){return jwt.sign({v:version},secret(),{subject:id,expiresIn:'7d',issuer:'twiggy-genie'})}
export const app=express();
app.disable('x-powered-by');
if(process.env.TRUST_PROXY==='1')app.set('trust proxy',1);
app.use(helmet());
app.use(cors({origin:(process.env.FRONTEND_URL??'http://localhost:5173').split(','),allowedHeaders:['Content-Type','Authorization','Mcp-Session-Id','MCP-Protocol-Version','Last-Event-ID'],exposedHeaders:['Mcp-Session-Id']}));
app.use(express.json({limit:'128kb'}));
const automatedTest=()=>process.env.NODE_ENV==='test'||(process.env.NODE_ENV!=='production'&&process.env.GENIE_OFFLINE_TEST==='1');
app.use(rateLimit({windowMs:60000,limit:600,skip:automatedTest}));
const authLimit=rateLimit({windowMs:60000,limit:60,skip:automatedTest});
type Authed=Request & {userId:string};
const auth=async(req:Request,_res:Response,next:NextFunction)=>{
 try{
  const h=req.headers.authorization;
  if(!h?.startsWith('Bearer '))return next(new c.Fault(401,'AUTH','Bearer token required'));
  const data=jwt.verify(h.slice(7),secret(),{issuer:'twiggy-genie',algorithms:['HS256']}) as jwt.JwtPayload;
  const u=await c.db.user.findUnique({where:{id:String(data.sub)}});
  if(!u||u.tokenVersion!==data.v)return next(new c.Fault(401,'AUTH','Session expired'));
  (req as Authed).userId=u.id;next();
 }catch{next(new c.Fault(401,'AUTH','Invalid bearer token'))}
};
const uid=(r:Request)=>(r as Authed).userId;
const route=(fn:(r:Request,s:Response)=>Promise<unknown>)=>async(r:Request,s:Response,next:NextFunction)=>{try{const data=await fn(r,s);if(!s.headersSent&&!s.writableEnded)s.json(data)}catch(e){next(e)}};
const reg=z.object({name:z.string().trim().min(2).max(100),email:z.string().email().max(254),password:z.string().min(8).max(72)});
app.get('/health',route(async()=>{await c.db.$queryRaw`SELECT 1`;return {status:'ok'}}));
app.post('/api/auth/register',authLimit,route(async(r,s)=>{
 const v=reg.parse(r.body);const passwordHash=await bcrypt.hash(v.password,12);
 const u=await c.db.user.create({data:{name:v.name,email:v.email.toLowerCase(),passwordHash,profile:{create:{}},cart:{create:{}}}});
 s.status(201);return {token:token(u.id,u.tokenVersion),name:u.name};
}));
app.post('/api/auth/login',authLimit,route(async(r)=>{
 const v=reg.pick({email:true,password:true}).parse(r.body);
 const u=await c.db.user.findUnique({where:{email:v.email.toLowerCase()}});
 if(!u||!await bcrypt.compare(v.password,u.passwordHash))return c.fail('AUTH','Invalid email or password',401);
 return {token:token(u.id,u.tokenVersion),name:u.name};
}));
app.post('/api/eval/token',authLimit,route(async(r,s)=>{
 const v=c.profileSchema.required({diet:true,allergens:true,city:true,budget:true}).parse(r.body);
 const u=await c.db.user.create({data:{name:'Evaluation user',email:randomUUID()+'@eval.invalid',passwordHash:await bcrypt.hash(randomBytes(32).toString('hex'),10),profile:{create:v},cart:{create:{}}}});
 s.status(201);return {token:token(u.id,u.tokenVersion)};
}));
app.get('/api/public/restaurants',route(async r=>{
 const q={...r.query} as Record<string,unknown>;
 for(const k of ['max_price','min_rating','max_eta','spice_level','page'])if(q[k]!==undefined)q[k]=Number(q[k]);
 if(q.open!==undefined)q.open=q.open==='true';
 if(typeof q.allergens==='string')q.allergens=q.allergens.split(',').map(s=>s.trim()).filter(Boolean);
 return c.search(null,c.searchSchema.parse(q));
}));
app.get('/api/public/restaurants/:id',route(async r=>c.menu(null,String(r.params.id),r.query.city===undefined?undefined:String(r.query.city))));
app.use('/api',auth);
app.post('/api/auth/logout',route(async r=>{await c.db.user.update({where:{id:uid(r)},data:{tokenVersion:{increment:1}}});return {ok:true}}));
app.get('/api/profile',route(async r=>c.profile(uid(r))));
app.patch('/api/profile',route(async r=>{
 const data=c.profileSchema.extend({address:z.string().max(500).optional(),cuisines:z.array(z.string().max(80)).max(20).optional(),spice:z.number().int().min(1).max(5).optional(),lat:z.number().min(-90).max(90).nullable().optional(),lng:z.number().min(-180).max(180).nullable().optional()}).parse(r.body);
 return c.locked(uid(r),async tx=>{
  const current=await c.profile(uid(r),tx);
  const changed=!!data.city&&data.city!==current.city||data.address!==undefined&&data.address!==current.address;
  if((data.lat!=null)!==(data.lng!=null))return c.fail('LOCATION','Provide both latitude and longitude');
  return tx.profile.update({where:{userId:uid(r)},data:{...(changed?{lat:null,lng:null}:{}),...data,version:{increment:1}}});
 });
}));
app.get('/api/restaurants',route(async r=>{
 const q={...r.query} as Record<string,unknown>;
 for(const k of ['max_price','min_rating','max_eta','spice_level','page'])if(q[k]!==undefined)q[k]=Number(q[k]);
 if(q.open!==undefined)q.open=q.open==='true';
 if(typeof q.allergens==='string')q.allergens=q.allergens.split(',').map(s=>s.trim()).filter(Boolean);
 return c.search(uid(r),c.searchSchema.parse(q));
}));
app.get('/api/restaurants/:id',route(async r=>c.menu(uid(r),String(r.params.id),r.query.city===undefined?undefined:String(r.query.city))));
app.get('/api/restaurants/:id/menu',route(async r=>c.menu(uid(r),String(r.params.id),r.query.city===undefined?undefined:String(r.query.city))));
app.get('/api/dishes/search',route(async r=>c.search(uid(r),c.searchSchema.parse({query:r.query.query??'',city:r.query.city}))));
app.get('/api/cart',route(async r=>c.getCart(uid(r))));
const item=z.object({dish_id:z.string().min(1),quantity:z.number().int().min(1).max(20)});
app.post('/api/cart/items',route(async r=>{const v=item.parse(r.body);return c.changeCart(uid(r),v.dish_id,v.quantity)}));
app.post('/api/cart/items/:id/adjust',route(async r=>{
 const v=z.object({operation:z.enum(['increment','decrement','remove']),requestId:z.string().uuid()}).strict().parse(r.body);
 const id=String(r.params.id),hash=createHash('sha256').update(id+':'+v.operation).digest('hex');
 return c.changeCart(uid(r),id,v.operation==='increment'?1:v.operation==='decrement'?-1:0,
  v.operation==='remove'?'set':'delta',undefined,{requestId:v.requestId,payloadHash:hash});
}));
app.patch('/api/cart/items/:id',route(async r=>c.changeCart(uid(r),String(r.params.id),z.object({quantity:z.number().int().min(0).max(20)}).parse(r.body).quantity,'set')));
app.delete('/api/cart/items/:id',route(async r=>c.changeCart(uid(r),String(r.params.id),0,'set')));
app.delete('/api/cart',route(async r=>c.clearCart(uid(r))));
app.post('/api/orders/preview',route(async r=>c.preview(uid(r))));
app.post('/api/orders/cancel-preview',route(async r=>{
 const id=z.object({confirmation_id:z.string().uuid()}).parse(r.body).confirmation_id;
 await c.locked(uid(r),tx=>tx.orderConfirmation.updateMany({where:{id,userId:uid(r)},data:{consumed:true}}));
 return {ok:true};
}));
app.post('/api/orders/confirm-high-value',route(async r=>c.approveHighValue(uid(r),z.object({confirmation_id:z.string().uuid()}).parse(r.body).confirmation_id)));
app.post('/api/orders/place',route(async r=>{const v=z.object({confirmation_id:z.string().uuid(),high_value_acknowledged:z.boolean().optional()}).parse(r.body);return c.place(uid(r),v.confirmation_id)}));
app.get('/api/orders',route(async r=>c.listOrders(uid(r))));
app.get('/api/orders/:id',route(async r=>c.orderFor(uid(r),String(r.params.id))));
app.post('/api/orders/:id/reorder',route(async r=>{
 const requestId=z.object({requestId:z.string().uuid()}).parse(r.body).requestId;
 const order=await c.orderFor(uid(r),String(r.params.id));
 const hash=createHash('sha256').update('reorder:'+order.id).digest('hex');
 return c.addGenieItems(uid(r),order.items.map(i=>({dishId:i.dishId,quantity:i.quantity})),requestId,hash);
}));
app.post('/api/orders/:id/cancel',route(async r=>c.cancel(uid(r),String(r.params.id))));
app.get('/api/orders/:id/events',route(async(r,s)=>{
 const id=uid(r),orderId=String(r.params.id);await c.orderFor(id,orderId);
 s.setHeader('Content-Type','text/event-stream');s.setHeader('Cache-Control','no-cache');s.flushHeaders();
 let closed=false;s.on('close',()=>{closed=true});
 while(!closed){const o=await c.orderFor(id,orderId);s.write('data: '+JSON.stringify(o)+'\n\n');if(['DELIVERED','CANCELLED'].includes(o.status))break;await new Promise(a=>setTimeout(a,3000))}
 s.end();
}));
app.get('/api/conversations',route(async r=>c.db.conversation.findMany({where:{userId:uid(r)},orderBy:{createdAt:'desc'},take:50,include:{messages:{orderBy:{createdAt:'asc'}}}})));
app.post('/api/chat',route(async(r,s)=>{
 const v=z.object({text:z.string().trim().min(1).max(4000),conversationId:z.string().optional(),requestId:z.string().uuid().optional()}).parse(r.body);
 const userId=uid(r),requestId=v.requestId??randomUUID();
 const textHash=createHash('sha256').update(v.text).digest('hex');
 const claim=await c.db.$queryRaw<{id:string}[]>`INSERT INTO "ChatSubmission" ("id","userId","requestId","textHash","status","events")
  VALUES (${randomUUID()},${userId},${requestId},${textHash},'running','[]'::jsonb) ON CONFLICT ("userId","requestId") DO NOTHING RETURNING "id"`;
 if(!claim.length){
  const [existing]=await c.db.$queryRaw<{id:string;textHash:string;status:string;events:unknown[];createdAt:Date}[]>`
   SELECT * FROM "ChatSubmission" WHERE "userId"=${userId} AND "requestId"=${requestId}`;
  if(existing.textHash!==textHash)return c.fail('CONFLICT','Submission ID was used for a different message',409);
  if(existing.status==='complete'){
   s.setHeader('Content-Type','text/event-stream');s.setHeader('Cache-Control','no-cache');
   for(const event of existing.events as unknown[])s.write('data: '+JSON.stringify(event)+'\n\n');
   s.end();return;
  }
  const stale=existing.status==='running'&&Date.now()-existing.createdAt.getTime()>180000;
  if(existing.status!=='failed'&&!stale)return c.fail('IN_PROGRESS','This request is still processing. Please retry shortly.',409);
  const retry=await c.db.$executeRaw`UPDATE "ChatSubmission" SET "status"='running',"events"='[]'::jsonb,"createdAt"=CURRENT_TIMESTAMP
   WHERE "id"=${existing.id} AND "status"=${existing.status} AND "createdAt"=${existing.createdAt}`;
  if(!retry)return c.fail('IN_PROGRESS','This request is still processing. Please retry shortly.',409);
 }
 // Finish and record the request even if the browser disconnects. A retry can replay it.
 const events:unknown[]=[];const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),90000);
 try{
  await chat(userId,v.conversationId,v.text,s,controller.signal,requestId,event=>events.push(event));
  const complete=events.some((e:any)=>e.type==='done');
  await c.db.$executeRaw`UPDATE "ChatSubmission" SET "status"=${complete?'complete':'failed'},"events"=${JSON.stringify(events)}::jsonb
   WHERE "userId"=${userId} AND "requestId"=${requestId}`;
 }catch(error){
  await c.db.$executeRaw`UPDATE "ChatSubmission" SET "status"='failed' WHERE "userId"=${userId} AND "requestId"=${requestId}`;
  throw error;
 }finally{clearTimeout(timer);if(s.headersSent&&!s.writableEnded&&!s.destroyed)s.end()}
}));
app.all('/mcp',auth,(r,s,next)=>{const start=Date.now();s.on('finish',()=>console.log(JSON.stringify({endpoint:'mcp',method:r.method,status:s.statusCode,durationMs:Date.now()-start})));next()},route(async(r,s)=>{
 const server=createTools(uid(r));const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined});
 s.on('close',()=>{void transport.close();void server.close()});
 await server.connect(transport);await transport.handleRequest(r,s,r.body);
}));
app.use((e:unknown,_r:Request,s:Response,_n:NextFunction)=>{
 if(s.headersSent){s.end();return}
 if(e instanceof z.ZodError){s.status(400).json({error:'VALIDATION',message:'Invalid request',details:e.issues.map(i=>({path:i.path,message:i.message}))});return}
 if(e instanceof c.Fault){s.status(e.status).json({error:e.code,message:e.message});return}
 if((e as {code?:string})?.code==='P2002'){s.status(409).json({error:'CONFLICT',message:'Record already exists'});return}
 console.error('Request failed',e instanceof Error?e.name:'unknown');
 s.status(500).json({error:'INTERNAL',message:'Request could not be completed'});
});
if(process.env.NODE_ENV==='production'){
 const web=path.resolve('dist/web');
 if(existsSync(web)){
  app.use('/catalog',express.static(path.join(web,'catalog'),{maxAge:'1d',etag:true}));
  app.use(express.static(web));
  app.get(/^(?!\/api(?:\/|$)|\/mcp(?:\/|$)|\/health$).*/,(_r,s)=>s.sendFile(path.join(web,'index.html')));
 }
}
