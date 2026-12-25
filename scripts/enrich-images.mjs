import {readFile,writeFile,mkdir} from 'node:fs/promises';
import sharp from 'sharp';
import {normalizeName,normalizeUrl,sha256,perceptualHash,distance} from './image-utils.mjs';
const readJson=async p=>JSON.parse(await readFile(p,'utf8'));
const root='data/official/twiggy_genie_v1';
const dishes=await readJson(root+'/dishes.json'), restaurants=await readJson(root+'/restaurants.json');
const reviewed=await readJson('data/menu-cover-approvals.json');
const restaurantOverrides=reviewed.map(({id:entityId,...a})=>({
 ...a,entityType:'restaurant',entityId,name:restaurants.find(r=>r.id===entityId)?.name,
 verification:'visual',confidence:'representative',verifiedAt:'2026-12-23'
}));
// Explicit reviewed photos supersede prior seeded/generated assignments.
const approvals=[...await readJson('data/image-approvals.json'),...await readJson('data/generated-approvals.json')]
 .filter(a=>a.entityType!=='restaurant').concat(restaurantOverrides);
const entities=[...dishes.map(x=>({entityType:'dish',entityId:x.id,name:x.name})),...restaurants.map(x=>({entityType:'restaurant',entityId:x.id,name:x.name}))];
const entries=entities.map(e=>({...e,imageId:e.entityType+':'+e.entityId,normalizedName:normalizeName(e.name),localPath:null,source:null,license:null,licenseUrl:null,artist:null,sha256:null,perceptualHash:null,verification:'pending',confidence:null,verifiedAt:null}));
const index=new Map(entries.map(e=>[e.imageId,e]));
const usedUrls=new Set(),usedHashes=new Set(),usedPerceptual=[];
const compact={dish:{},restaurant:{}};
const outputs=[];
// Resolve reviewed candidates at build time. Ambiguous names never select a record.
// Variants and equivalents require an explicit target ID, diet and visual approval.
function resolveApproval(a){
 if(a.entityId)return index.get(a.entityType+':'+a.entityId);
 if(a.entityType!=='dish'||!a.name)return undefined;
 const matches=entries.filter(e=>e.entityType==='dish'&&e.normalizedName===normalizeName(a.name));
 return matches.length===1?matches[0]:undefined;
}
for(const a of approvals){
 const e=resolveApproval(a);
 if(!e||e.normalizedName!==normalizeName(a.name))throw new Error('Unknown or mismatched entity '+a.entityId);
 if((!a.matchType||a.matchType==='exact')&&a.sourceName&&normalizeName(a.sourceName)!==e.normalizedName)
  throw new Error('Exact source name mismatch: '+e.entityId);
 if(a.matchType&&a.matchType!=='exact'){
  const dish=dishes.find(d=>d.id===e.entityId);
  if(e.entityType!=='dish'||!['verified-variant','verified-equivalent'].includes(a.matchType)||!a.sourceName||a.vegType!==dish?.veg_type)
   throw new Error('Variant requires a reviewed source name and matching dietary type: '+e.entityId);
 }
 if(e.verification!=='pending'||a.verification!=='visual'||!a.license||!a.artist||!a.verifiedAt)throw new Error('Invalid approval '+a.entityId);
 const source=normalizeUrl(a.source);
 const original=await readFile(a.file);
 const optimized=await sharp(original).rotate().resize({width:1000,height:750,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer();
 const hash=sha256(optimized), phash=await perceptualHash(optimized);
 if(usedUrls.has(source)||usedHashes.has(hash)||usedPerceptual.some(h=>distance(h,phash)<=4))throw new Error('Duplicate or near duplicate: '+e.entityId);
 usedUrls.add(source);usedHashes.add(hash);usedPerceptual.push(phash);
 const basename=a.slug??e.entityId;
 if(!/^[a-zA-Z0-9-]+$/.test(basename))throw new Error('Invalid image basename');
 const relative='/catalog/'+e.entityType+'/'+basename+'.webp';
 outputs.push([relative,optimized]);
 const small='/catalog/'+e.entityType+'/'+basename+'-sm.webp';
 outputs.push([small,await sharp(original).rotate().resize({width:400,height:300,fit:'inside',withoutEnlargement:true}).webp({quality:80}).toBuffer()]);
 Object.assign(e,{localPath:relative,smallPath:small,source:a.source,license:a.license,licenseUrl:a.licenseUrl,artist:a.artist,generated:a.generated??false,sha256:hash,perceptualHash:phash,verification:'verified',matchType:a.matchType??'exact',sourceName:a.sourceName??a.name,confidence:a.confidence,verifiedAt:a.verifiedAt});
 compact[e.entityType][e.entityId]={path:relative,small,source:a.source,artist:a.artist,license:a.license,licenseUrl:a.licenseUrl,generated:a.generated??false};
}
for(const [path,bytes] of outputs){
 const target='web/public'+path;
 await mkdir(target.slice(0,target.lastIndexOf('/')),{recursive:true});
 await writeFile(target,bytes);
}
await writeFile('data/image-registry.json',JSON.stringify(entries,null,2)+'\n');
await writeFile('web/src/verified-images.json',JSON.stringify(compact,null,2)+'\n');
console.log('Registry:',entries.length,'entities,',approvals.length,'verified assignments');
