import {spawnSync} from 'node:child_process';
import {PrismaClient} from '@prisma/client';

// Preview builds must never mutate the production catalogue.
if(process.env.VERCEL_ENV==='production'){
 if(!process.env.DATABASE_URL)throw new Error('Production DATABASE_URL is required');
 function run(args){
  const result=spawnSync(process.execPath,args,{stdio:'inherit',env:process.env});
  if(result.status!==0)throw new Error('Production database setup failed');
 }
 run(['node_modules/prisma/build/index.js','migrate','deploy']);
 const db=new PrismaClient();
 let empty;
 try{empty=await db.restaurant.count()===0}finally{await db.$disconnect()}
 if(empty)run(['--import','tsx','scripts/seed.ts']);
}
