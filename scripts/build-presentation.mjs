import {readFile,writeFile} from 'node:fs/promises';
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const restaurants=await read('data/official/twiggy_genie_v1/restaurants.json');
const dishes=await read('data/official/twiggy_genie_v1/dishes.json');
const reviewed=await read('data/restaurant-reviewed-photos.json');
const candidates=await read('data/menu-cover-candidates.json');
const oldOverrides=await read('data/restaurant-photo-overrides.json');
const themes={dosa:'South Indian',south:'South Indian',chinese:'Chinese',biryani:'Biryani',curry:'North Indian',tandoor:'North Indian',sweets:'Desserts',chaat:'Street Food',healthy:'Healthy',seafood:'Seafood'};
const generated=(file,cuisine)=>({file:'assets/menu-cover-generated/'+file+'.png',cuisine,source:'urn:twiggy:menu-cover:'+file,artist:'OpenAI image generation',license:'AI-generated illustration',licenseUrl:'https://openai.com/policies/terms-of-use/',generated:true,title:file});
const fixed={R001:generated('r001','South Indian'),R031:generated('r031','Desserts'),R085:generated('r085','South Indian'),
 R019:generated('r019','Chinese'),R049:generated('r049','North Indian'),R055:generated('r055','Desserts'),
 R109:generated('r109','Street Food'),
 R073:{...generated('r073','North Indian'),file:'assets/generated-tiles/restaurant-R073.png'}};
const pool=[...reviewed.map(x=>({...x,cuisine:themes[x.theme]})),
 ...['R001','R031'].map(id=>({...oldOverrides[id],cuisine:themes[oldOverrides[id].theme],license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/'})),...candidates,
 ...['quinoa','paneer','millet','sprouts','chicken'].map(x=>generated(x,'Healthy')),generated('chilli-paneer','Chinese')];
const classifyName=n=>{
 if(/dosa|tiffin/i.test(n))return 'South Indian';
 if(/biryani/i.test(n))return 'Biryani';
 if(/sweet|dessert/i.test(n))return 'Desserts';
 if(/chaat/i.test(n))return 'Street Food';
 if(/dragon/i.test(n))return 'Chinese';
 if(/coastal/i.test(n))return 'Seafood';
 if(/green/i.test(n))return 'Healthy';
 if(/tadka|grill/i.test(n))return 'North Indian';
 return null;
};
const names={
 'South Indian':['Dakshin Kitchen','Coconut Leaf Kitchen','Southern Spice Kitchen','Idli & Dosa Kitchen'],
 Chinese:['Wok Garden','Jade Wok','Chilli Wok','Golden Wok'],
 Biryani:['Saffron Biryani Kitchen','Dum Rice House','Hyderabad Biryani Kitchen','Biryani Table'],
 'Street Food':['Street Snack Kitchen','Puri & Pav House','Chaat Street Kitchen','Pav Junction'],
 Healthy:['Fresh Bowl Kitchen','Green Grain Kitchen','Harvest Bowl','Fresh Sprouts Kitchen'],
 Desserts:['The Dessert House','Saffron Sweets','Sweet Spoon Kitchen','Dessert Studio'],
 'North Indian':['North Indian Kitchen','Tandoor Table','Dal & Curry Kitchen','Saffron Curry House'],
 Seafood:['Coastal Fish Kitchen','Harbour Curry House','Seafood Table','Coastal Curry Kitchen']
};
const special={R001:'Dakshin Kitchen',R031:'The Dessert House',R085:'Southern Spice Kitchen'};
const base=n=>n.replace(/ \((Regular|Large|Special|Combo)\)$/,'');
const category=(c,n)=>{
 if(c==='South Indian')return /dosa/i.test(n)?'Dosa varieties':/idli|vada/i.test(n)?'Idli and vada':/rice/i.test(n)?'Rice dishes':/chicken/i.test(n)?'Non-vegetarian dishes':'Breakfast';
 if(c==='Desserts')return /brownie/i.test(n)?'Cakes and brownies':/custard/i.test(n)?'Custards':'Indian sweets';
 if(c==='Biryani')return /paneer|veg/i.test(n)?'Vegetarian biryani':/chicken/i.test(n)?'Chicken biryani':'Other biryani';
 if(c==='Chinese')return /rice/i.test(n)?'Fried rice':/noodles/i.test(n)?'Noodles':'Wok dishes';
 if(c==='Street Food')return /roll/i.test(n)?'Rolls':/puri|chaat/i.test(n)?'Chaat':'Pav and snacks';
 if(c==='Healthy')return /salad|chaat/i.test(n)?'Salads and chaat':/khichdi/i.test(n)?'Grain dishes':'Bowls';
 if(c==='Seafood')return /fish/i.test(n)?'Fish dishes':/crab|prawn/i.test(n)?'Seafood curries':'Coastal plates';
 return /rice|paratha|bhature/i.test(n)?'Rice and breads':'Curries and dal';
};
const used=new Set(),usedNames=new Set(),presentation=[],photos=[];
for(const r of restaurants){
 const menu=dishes.filter(d=>d.restaurant_id===r.id);
 const inferred=classifyName(r.name),conflict=!!inferred&&inferred!==r.cuisine;
 let displayName=special[r.id]??(conflict?names[r.cuisine][(Number(r.id.slice(1))-1)%names[r.cuisine].length]+' · '+Number(r.id.slice(1)):r.name);
 if(usedNames.has(displayName))displayName+=' · '+r.id;
 usedNames.add(displayName);
 const photo=fixed[r.id]??pool.find(p=>p.cuisine===r.cuisine&&!used.has(p.source));
 if(!photo)throw new Error('No unique cover for '+r.id+' '+r.cuisine);
 if(used.has(photo.source))throw new Error('Repeated cover '+photo.source);
 used.add(photo.source);
 const groups=new Map();
 for(const d of menu){const name=category(r.cuisine,d.name);if(!groups.has(name))groups.set(name,[]);groups.get(name).push(d.id)}
 const examples=[...new Set(menu.map(d=>base(d.name)))].slice(0,3);
 const slug=r.id.toLowerCase()+'-menu-v3';
 presentation.push({restaurantId:r.id,originalName:r.name,displayName,displayCuisine:r.cuisine,
  coverImage:'/catalog/restaurant/'+slug+'.webp',displayDescription:'Explore '+r.cuisine+' favourites including '+examples.join(', ')+'.',
  menuCategories:[...groups].map(([name,dishIds])=>({name,dishIds})),imageVerificationStatus:'representative',
  nameAudit:{conflict,inferredCuisine:inferred}});
 photos.push({...photo,id:r.id,name:r.name,slug});
}
await writeFile('data/restaurant-presentation.json',JSON.stringify(presentation,null,2)+'\n');
await writeFile('web/src/restaurant-presentation.json',JSON.stringify(presentation)+'\n');
await writeFile('data/menu-cover-approvals.json',JSON.stringify(photos,null,2)+'\n');
console.log('Presentation records',presentation.length,'name conflicts',presentation.filter(p=>p.nameAudit.conflict).length);
