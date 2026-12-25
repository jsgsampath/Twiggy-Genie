import {readFile,writeFile,mkdir,access} from 'node:fs/promises';
import sharp from 'sharp';
import {sha256} from './image-utils.mjs';
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const dishes=await read('data/official/twiggy_genie_v1/dishes.json');
const restaurants=await read('data/official/twiggy_genie_v1/restaurants.json');
const registry=await read('data/image-registry.json');
export const baseName=s=>s.toLowerCase().trim().replace(/ [(](regular|special|combo|large|classic|premium|mini|family pack|extra|deluxe)[)]$/i,'').replace(/\s+/g,' ');
const approved=registry.filter(e=>e.entityType==='dish'&&e.verification==='verified'&&e.localPath);
const groups=new Map();
for(const e of approved){
 if(baseName(e.name)!==baseName(e.sourceName??''))throw new Error('Unmatched source '+e.entityId);
 const key=baseName(e.name);
 groups.set(key,[...(groups.get(key)??[]),e]);
}
const byId=new Map(approved.map(e=>[e.entityId,e]));
const officialById=new Map(dishes.map(d=>[d.id,d]));
const aliases={},resolved=[],issues=[];
for(const d of dishes){
 const candidates=(groups.get(baseName(d.name))??[]).filter(e=>officialById.get(e.entityId)?.veg_type===d.veg_type);
 const exact=byId.get(d.id);
 const sameVariant=candidates.filter(e=>e.name.toLowerCase()===d.name.toLowerCase());
 const pool=sameVariant.length?sameVariant:candidates;
 const source=exact??pool[Number(d.id.replace(/\D/g,''))%Math.max(1,pool.length)];
 if(!source){issues.push(d.id);continue}
 if(!exact)aliases[d.id]=source.entityId;
 resolved.push({dishId:d.id,name:d.name,baseName:baseName(d.name),sourceId:source.entityId,
  path:source.localPath,small:source.smallPath,match:exact?'approved-id':'same-base'});
}
const files=new Map();
for(const e of registry.filter(e=>e.verification==='verified'&&e.localPath)){
 for(const path of [e.localPath,e.smallPath]){
  try{
   await access('web/public'+path);
   const bytes=await readFile('web/public'+path),meta=await sharp(bytes).metadata();
   if(!bytes.length||!meta.width||!meta.height)throw new Error('Invalid image');
   await sharp(bytes).resize(16,16).raw().toBuffer();
   if(path===e.localPath&&sha256(bytes)!==e.sha256)throw new Error('Hash mismatch');
   files.set(path,true);
  }catch(error){issues.push(e.imageId+' '+path+' '+error.message)}
 }
}
const covers=registry.filter(e=>e.entityType==='restaurant'&&e.verification==='verified'&&e.localPath);
const uses=new Map();
for(const d of resolved)uses.set(d.path,(uses.get(d.path)??0)+1);
const report={restaurants:restaurants.length,restaurantCoverage:covers.length,dishes:dishes.length,dishCoverage:resolved.length,
 approvedDishIds:approved.length,sameBaseAliases:Object.keys(aliases).length,baseDishes:groups.size,
 uniqueFiles:files.size,sharedDishImages:[...uses.values()].filter(n=>n>1).length,
 unresolved:dishes.length-resolved.length,issues,
 visualReview:'Existing approved source images reused only for identical normalized base dishes. Variant serving presentation may differ.'};
await mkdir('reports',{recursive:true});
await writeFile('data/resolved-dish-images.json',JSON.stringify(resolved,null,2)+'\n');
await writeFile('web/src/dish-image-aliases.json',JSON.stringify(aliases)+'\n');
await writeFile('reports/resolved-image-audit.json',JSON.stringify(report,null,2)+'\n');
console.log(report);
if(issues.length||resolved.length!==dishes.length||covers.length!==restaurants.length)process.exitCode=1;
