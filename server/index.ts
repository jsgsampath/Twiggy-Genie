import { existsSync } from 'node:fs';
if(existsSync('.env'))process.loadEnvFile('.env');
if(!process.env.JWT_SECRET||process.env.JWT_SECRET.length<32||!process.env.DATABASE_URL)throw new Error('Set DATABASE_URL and JWT_SECRET (32+ characters)');
if((process.env.AI_PROVIDER??'groq')!=='groq')throw new Error('AI_PROVIDER must be groq');
if(!process.env.GROQ_API_KEY)console.warn('Genie AI is not configured. Set GROQ_API_KEY in the server .env file.');
const {app}=await import('./app.js');
const {tick,db}=await import('./core.js');
const {diagnostic}=await import('./diagnostics.js');
try{await db.$connect();await db.$queryRaw`SELECT 1`;}
catch(error){console.error('Database startup failed',JSON.stringify(diagnostic(error)));await db.$disconnect();process.exit(1)}
const server=app.listen(Number(process.env.PORT??4000),()=>console.log('Twiggy Commerce listening'));
let active:Promise<unknown>|undefined;
const timer=setInterval(()=>{
 if(active)return;
 active=tick().catch(error=>console.error('Simulator tick failed',JSON.stringify(diagnostic(error)))).finally(()=>{active=undefined});
},1000);
for(const signal of ['SIGTERM','SIGINT'] as const)process.on(signal,()=>{
 clearInterval(timer);
 server.close(()=>{void Promise.resolve(active).then(()=>db.$disconnect()).then(()=>process.exit(0))});
});
