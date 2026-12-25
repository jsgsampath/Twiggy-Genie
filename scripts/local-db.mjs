import EmbeddedPostgres from 'embedded-postgres';
import pgClient from 'pg';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export async function startLocalDatabase(){
 const dir=resolve('.local/postgres');
 const pg=new EmbeddedPostgres({databaseDir:dir,user:'postgres',password:'local-development-only',port:55432,
  persistent:true,authMethod:'scram-sha-256',postgresFlags:['-h','127.0.0.1'],autoRehydrateSymlinks:true});
 if(!existsSync(dir+'/PG_VERSION'))await pg.initialise();
 await pg.start();
 try{
  const client=new pgClient.Client({host:'127.0.0.1',port:55432,user:'postgres',password:'local-development-only',database:'postgres'});
  await client.connect();
  try{
   const exists=await client.query("SELECT 1 FROM pg_database WHERE datname = 'twiggy_utf8'");
   if(!exists.rowCount)await client.query("CREATE DATABASE twiggy_utf8 WITH TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'");
  }finally{await client.end()}
 }catch(error){await pg.stop();throw error}
 console.log('Local PostgreSQL ready on 127.0.0.1:55432');
 return ()=>pg.stop();
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const stop=await startLocalDatabase();
 let stopping=false;
 for(const sig of ['SIGINT','SIGTERM'])process.on(sig,async()=>{
  if(stopping)return;stopping=true;await stop();process.exit(0);
 });
 setInterval(()=>{},60000);
}
