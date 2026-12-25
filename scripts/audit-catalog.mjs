import {readFile,writeFile,mkdir,access} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {PrismaClient} from '@prisma/client';
import {normalizeName,normalizeUrl,sha256,perceptualHash,distance} from './image-utils.mjs';
if(existsSync('.env'))process.loadEnvFile('.env');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const root='data/official/twiggy_genie_v1';
const restaurants=await read(root+'/restaurants.json'),dishes=await read(root+'/dishes.json'),registry=await read('data/image-registry.json');
const resolved=await read('data/resolved-dish-images.json');
const resolvedById=new Map(resolved.map(d=>[d.dishId,d]));
function csvRows(text){
 const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++}else quoted=!quoted}
  else if(c===','&&!quoted){row.push(field);field=''}
  else if(c==='\n'&&!quoted){row.push(field.replace(/\r$/,''));rows.push(row);row=[];field=''}
  else field+=c;
 }
 if(field||row.length){row.push(field);rows.push(row)}
 return rows;
}
const duplicates=values=>values.length-new Set(values).size;
const rid=new Set(restaurants.map(r=>r.id)),did=new Set(dishes.map(d=>d.id));
const cities=[...new Set(restaurants.map(r=>r.city))].sort();
const csvRestaurantIds=csvRows(await readFile(root+'/restaurants.csv','utf8')).slice(1).map(r=>r[0]);
const csvDishIds=csvRows(await readFile(root+'/dishes.csv','utf8')).slice(1).map(r=>r[0]);
const data={source:'official JSON',totalRestaurants:restaurants.length,totalDishes:dishes.length,uniqueRestaurantIds:rid.size,uniqueDishIds:did.size,
 duplicateRestaurantIds:duplicates(restaurants.map(r=>r.id)),duplicateDishIds:duplicates(dishes.map(d=>d.id)),
 invalidRelationships:dishes.filter(d=>!rid.has(d.restaurant_id)).length,
 restaurantsPerCity:Object.fromEntries(cities.map(c=>[c,restaurants.filter(r=>r.city===c).length])),
 csvVerification:{restaurantIdsMatch:JSON.stringify([...csvRestaurantIds].sort())===JSON.stringify([...rid].sort()),dishIdsMatch:JSON.stringify([...csvDishIds].sort())===JSON.stringify([...did].sort())},
 database:{status:'not checked'}};
const db=new PrismaClient();
try{
 const [rs,ds]=await Promise.all([db.restaurant.findMany(),db.dish.findMany()]);
 const rm=new Map(rs.map(r=>[r.id,r])),dm=new Map(ds.map(d=>[d.id,d]));
 const restaurantDifferences=restaurants.filter(r=>{const v=rm.get(r.id);return !v||v.name!==r.name||v.city!==r.city||v.cuisine!==r.cuisine||v.description!==r.description||v.lat!==r.lat||v.lng!==r.lng||v.rating!==r.rating||v.openHours!==r.open_hours||v.isOpen!==r.is_open||v.priceBand!==r.price_band}).map(r=>r.id);
 const dishDifferences=dishes.filter(d=>{const v=dm.get(d.id);return !v||v.restaurantId!==d.restaurant_id||v.name!==d.name||v.vegType!==d.veg_type||v.jainFriendly!==d.jain_friendly||v.spiceLevel!==d.spice_level||v.price!==d.price*100||v.prepMinutes!==d.prep_minutes||v.rating!==d.rating||JSON.stringify(v.allergens)!==JSON.stringify(d.allergens)}).map(d=>d.id);
 const cityChecks=[];
 for(const city of cities){
  const scoped=await db.restaurant.findMany({where:{city},select:{id:true,city:true}});
  cityChecks.push({city,count:scoped.length,incorrectCity:scoped.filter(r=>r.city!==city).length,unexpectedIds:scoped.filter(r=>!rid.has(r.id)||restaurants.find(x=>x.id===r.id)?.city!==city).map(r=>r.id)});
 }
 const imagePaths=new Map(registry.filter(e=>e.verification==='verified').map(e=>[e.imageId,e.localPath]));
 for(const d of resolved)imagePaths.set('dish:'+d.dishId,d.path);
 const imagePathDifferences=[...rs.filter(r=>(r.imagePath??null)!==(imagePaths.get('restaurant:'+r.id)??null)).map(r=>'restaurant:'+r.id),...ds.filter(d=>(d.imagePath??null)!==(imagePaths.get('dish:'+d.id)??null)).map(d=>'dish:'+d.id)];
 data.database={status:'checked',restaurants:rs.length,dishes:ds.length,imagePathDifferences,duplicateRestaurantRecords:duplicates(rs.map(r=>r.id)),duplicateDishRecords:duplicates(ds.map(d=>d.id)),
  extraRestaurantIds:rs.filter(r=>!rid.has(r.id)).map(r=>r.id),extraDishIds:ds.filter(d=>!did.has(d.id)).map(d=>d.id),
  invalidRelationships:ds.filter(d=>!rm.has(d.restaurantId)).length,restaurantDifferences,dishDifferences,cityChecks};
}catch(e){data.database={status:'unavailable',error:e instanceof Error?e.name:'unknown'}}
finally{await db.$disconnect()}
const images={totalRestaurants:restaurants.length,totalDishes:dishes.length,verifiedDishImages:0,verifiedRestaurantImages:0,uniqueImages:0,
 generatedImages:0,licensedPhotographs:0,
 sameBaseAliases:resolved.filter(d=>d.match==='same-base').length,
 duplicateUrls:[],duplicateFileHashes:[],nearDuplicates:[],brokenImages:[],missingImages:0,unverifiedImages:0,confirmedMismatches:[],hashMismatches:[],unverifiedVisualMatches:0,
 scope:'Approved source files and same-base dish aliases. Shared images for variants are intentional. Local image files checked.'};
const urls=new Map(),hashes=new Map(),perceptual=[],review=[];
const entityNames=new Map([...dishes.map(d=>['dish:'+d.id,d.name]),...restaurants.map(r=>['restaurant:'+r.id,r.name])]);
const registryIds=new Set();
for(const entry of registry){
 const expectedName=entityNames.get(entry.imageId);
 if(registryIds.has(entry.imageId)||!expectedName||normalizeName(expectedName)!==entry.normalizedName)
  images.confirmedMismatches.push(entry.imageId);
 registryIds.add(entry.imageId);
 if(entry.entityType==='dish'&&entry.verification!=='verified'&&resolvedById.has(entry.entityId)){
  images.verifiedDishImages++;continue;
 }
 if(entry.verification!=='verified'||!entry.localPath){
  images.missingImages++;images.unverifiedImages++;review.push(entry);continue;
 }
 const id=entry.imageId;
 if(entry.generated)images.generatedImages++;else images.licensedPhotographs++;
 if((!entry.matchType||entry.matchType==='exact')&&entry.sourceName&&normalizeName(entry.sourceName)!==entry.normalizedName)
  images.confirmedMismatches.push(id);
 if(entry.entityType==='dish')images.verifiedDishImages++;else images.verifiedRestaurantImages++;
 const url=normalizeUrl(entry.source);
 if(urls.has(url))images.duplicateUrls.push([urls.get(url),id]);else urls.set(url,id);
 try{
  const path='web/public'+entry.localPath;await access(path);
  if(!entry.smallPath)throw new Error('Missing thumbnail');
  await access('web/public'+entry.smallPath);
  const bytes=await readFile(path);
  const hash=sha256(bytes),phash=await perceptualHash(bytes);
  if(hash!==entry.sha256||phash!==entry.perceptualHash)images.hashMismatches.push(id);
  if(hashes.has(hash))images.duplicateFileHashes.push([hashes.get(hash),id]);else hashes.set(hash,id);
  for(const p of perceptual)if(distance(p.hash,phash)<=4)images.nearDuplicates.push({ids:[p.id,id],distance:distance(p.hash,phash)});
  perceptual.push({id,hash:phash});
 }catch{images.brokenImages.push(id)}
}
for(const id of entityNames.keys())if(!registryIds.has(id))images.confirmedMismatches.push(id);
images.uniqueImages=hashes.size;
images.unverifiedVisualMatches=review.length;
const csv=v=>'"'+String(v??'').replaceAll('"','""')+'"';
await mkdir('reports',{recursive:true});
await writeFile('reports/data-audit.json',JSON.stringify(data,null,2)+'\n');
await writeFile('reports/image-audit.json',JSON.stringify(images,null,2)+'\n');
await writeFile('reports/image-review.csv',['entity_type,entity_id,name,status',...review.map(e=>[e.entityType,e.entityId,e.name,e.verification].map(csv).join(','))].join('\n')+'\n');
await writeFile('reports/fix-summary.md',`# Catalogue accuracy audit

- Official JSON: ${data.totalRestaurants} restaurants and ${data.totalDishes} dishes.
- Restaurants per city: ${cities.map(c=>c+' '+data.restaurantsPerCity[c]).join(', ')}.
- Source duplicate IDs: ${data.duplicateRestaurantIds} restaurants, ${data.duplicateDishIds} dishes.
- Source invalid dish relationships: ${data.invalidRelationships}.
- Database audit: ${data.database.status}.
- Resolved assignments: ${images.verifiedDishImages} dish images, ${images.verifiedRestaurantImages} restaurant images. Same-base dish aliases reuse approved sources.
- Unique local image files: ${images.uniqueImages}.
- Duplicate URLs: ${images.duplicateUrls.length}. Duplicate hashes: ${images.duplicateFileHashes.length}. Near-duplicate pairs: ${images.nearDuplicates.length}.
- Broken local images: ${images.brokenImages.length}. Pending images: ${images.missingImages}.
- Confirmed mismatches in approved mappings: ${images.confirmedMismatches.length}. Pending mappings have not been visually verified.

The review queue lists unassigned records. Generated source scenes: ${images.generatedImages}. Licensed source photographs: ${images.licensedPhotographs}. Restaurant covers are representative cuisine images. Run the image resolver after changing approved sources, then synchronize and audit.
`);
console.log('Audit written to reports/',{restaurants:restaurants.length,dishes:dishes.length,verified:images.uniqueImages,pending:images.missingImages,database:data.database.status});
