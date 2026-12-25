import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {PrismaClient} from '@prisma/client';
if(existsSync('.env'))process.loadEnvFile('.env');
const entries=JSON.parse(await readFile('data/image-registry.json','utf8'));
const resolved=JSON.parse(await readFile('data/resolved-dish-images.json','utf8'));
const targetArg=process.argv.find(a=>a.startsWith('--restaurant-ids='));
const targets=targetArg?new Set(targetArg.slice('--restaurant-ids='.length).split(',')):null;
if(targets&&(!targets.size||[...targets].some(id=>!entries.some(e=>e.entityType==='restaurant'&&e.entityId===id&&e.verification==='verified'))))throw new Error('Unknown or unverified restaurant target');
const db=new PrismaClient();
try{
 for(const kind of ['dish','restaurant']){
  if(targets&&kind==='dish')continue;
  const table=kind==='dish'?db.dish:db.restaurant;
  if(kind==='dish'&&!targets){
   const groups=new Map();
   for(const d of resolved)groups.set(d.path,[...(groups.get(d.path)??[]),d.dishId]);
   for(const [imagePath,ids] of groups)await db.dish.updateMany({where:{id:{in:ids}},data:{imagePath}});
   console.log('Synchronized',resolved.length,'resolved dish image paths');
   continue;
  }
  const approved=entries.filter(e=>e.entityType===kind&&e.verification==='verified'&&(!targets||targets.has(e.entityId)));
  for(let i=0;i<approved.length;i+=100)await db.$transaction(approved.slice(i,i+100).map(e=>table.update({where:{id:e.entityId},data:{imagePath:e.localPath}})));
  const ids=approved.map(e=>e.entityId);
  if(!targets)await table.updateMany({where:{id:{notIn:ids},imagePath:{startsWith:'/catalog/'}},data:{imagePath:null}});
  console.log('Synchronized',approved.length,kind,'image paths');
 }
}finally{await db.$disconnect()}
