import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {spawn} from 'node:child_process';
import {connect} from 'node:net';
import pgClient from 'pg';

if(existsSync('.env'))process.loadEnvFile('.env');
if(!process.env.DATABASE_URL)throw new Error('Set DATABASE_URL in .env');
const url=new URL(process.env.DATABASE_URL);
const bundled=url.hostname==='127.0.0.1'&&url.port==='55432'&&url.pathname==='/twiggy_utf8'&&url.username==='postgres';
const require=createRequire(import.meta.url);
const children=[];
let stopDatabase,stopping=false;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function portOpen(host,port){
 return new Promise(resolve=>{
  const socket=connect({host,port:Number(port)});
  const finish=value=>{socket.destroy();resolve(value)};
  socket.setTimeout(1000,()=>finish(false));socket.once('connect',()=>finish(true));socket.once('error',()=>finish(false));
 });
}
async function databaseReady(){
 const client=new pgClient.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:1500});
 try{await client.connect();await client.query('SELECT 1');return true}
 catch{return false}finally{await client.end().catch(()=>{})}
}
function launch(args){
 const child=spawn(process.execPath,args,{stdio:'inherit',env:process.env});
 children.push(child);return child;
}
function run(args){
 return new Promise((resolve,reject)=>{
  const child=launch(args);
  child.once('error',reject);
  child.once('exit',code=>code===0?resolve():reject(new Error('Development setup command failed ('+code+')')));
 });
}
async function shutdown(code){
 if(stopping)return;stopping=true;
 for(const child of children)if(child.exitCode===null)child.kill();
 if(stopDatabase)await stopDatabase().catch(e=>console.error('Could not stop local PostgreSQL:',e.message));
 process.exit(code);
}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>void shutdown(0));
try{
 if(!await databaseReady()){
  if(!bundled)throw new Error('Configured PostgreSQL is unavailable. Start it or correct DATABASE_URL.');
  if(await portOpen('127.0.0.1',55432))throw new Error('Port 55432 is occupied but the configured database is unavailable. Check PostgreSQL credentials and database name.');
  console.log('Starting bundled local PostgreSQL...');
  const {startLocalDatabase}=await import('./local-db.mjs');
  stopDatabase=await startLocalDatabase();
  if(!await databaseReady())throw new Error('Local PostgreSQL started but DATABASE_URL could not connect.');
 }
 if(bundled){
  await run([join(dirname(require.resolve('prisma/package.json')),'build/index.js'),'migrate','deploy']);
  const {PrismaClient}=await import('@prisma/client');
  const db=new PrismaClient();
  let empty;try{empty=await db.restaurant.count()===0}finally{await db.$disconnect()}
  if(empty)await run(['--import','tsx','scripts/seed.ts']);
 }
 const port=process.env.PORT??4000;
 process.env.VITE_DEV_PROXY_TARGET??='http://127.0.0.1:'+port;
 const vitePort=process.env.VITE_PORT??'5173';
 process.env.FRONTEND_URL=[process.env.FRONTEND_URL??'http://localhost:'+vitePort,
  'http://127.0.0.1:'+vitePort,'http://localhost:'+vitePort].join(',');
 const api=launch([require.resolve('tsx/cli'),'watch','server/index.ts']);
 let ready=false;
 for(let i=0;i<120;i++){
  if(api.exitCode!==null)throw new Error('Backend exited before becoming ready.');
  try{const r=await fetch('http://127.0.0.1:'+port+'/health',{signal:AbortSignal.timeout(1000)});if(r.ok){ready=true;break}}catch{}
  await sleep(500);
 }
 if(!ready)throw new Error('Backend did not become ready. Check the backend output and port '+port+'.');
 const vite=launch([join(dirname(require.resolve('vite/package.json')),'bin/vite.js'),'--host','127.0.0.1','--port',vitePort,'--strictPort']);
 for(const child of [api,vite]){
  child.once('error',e=>{console.error(e.message);void shutdown(1)});
  child.once('exit',code=>{if(!stopping)void shutdown(code||1)});
 }
}catch(error){console.error('Development startup failed:',error.message);await shutdown(1)}
