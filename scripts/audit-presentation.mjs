import {readFile,writeFile,mkdir} from 'node:fs/promises';
await mkdir('reports',{recursive:true});
import assert from 'node:assert/strict';
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const restaurants=await read('data/official/twiggy_genie_v1/restaurants.json');
const dishes=await read('data/official/twiggy_genie_v1/dishes.json');
const presentation=await read('data/restaurant-presentation.json');
const registry=await read('data/image-registry.json');
const covers=new Map(registry.filter(e=>e.entityType==='restaurant').map(e=>[e.entityId,e]));
assert.equal(presentation.length,restaurants.length);
assert.equal(new Set(presentation.map(p=>p.displayName.toLowerCase())).size,restaurants.length);
for(const r of restaurants){
 const p=presentation.find(x=>x.restaurantId===r.id);assert(p,r.id);
 assert.equal(p.originalName,r.name);
 const ids=p.menuCategories.flatMap(c=>c.dishIds).sort();
 assert.deepEqual(ids,dishes.filter(d=>d.restaurant_id===r.id).map(d=>d.id).sort());
 assert.equal(p.coverImage,covers.get(r.id)?.localPath);
}
const conflicts=presentation.filter(p=>p.nameAudit.conflict);
const esc=s=>String(s).replaceAll('|','\\|');
const lines=['# Catalogue presentation mapping','','Name conflicts are detected using the documented name classifier. The official catalogue remains unchanged.','',
 '| ID | Original name | Display name | Cuisine | Name conflict | Cover |','|---|---|---|---|---|---|',
 ...presentation.map(p=>'| '+[p.restaurantId,p.originalName,p.displayName,p.displayCuisine,p.nameAudit.conflict?'Yes':'No',p.coverImage].map(esc).join(' | ')+' |')];
await writeFile('reports/presentation-mapping.md',lines.join('\n')+'\n');
await writeFile('reports/presentation-audit.json',JSON.stringify({restaurants:presentation.length,nameConflicts:conflicts.length,uniqueDisplayNames:presentation.length,categoryRelationshipsVerified:true,coverPathsMatchRegistry:true,classification:'Name keyword heuristic against official cuisine; review ambiguous names manually.'},null,2)+'\n');
console.log('Presentation checked:',presentation.length,'records;',conflicts.length,'name conflicts.');
