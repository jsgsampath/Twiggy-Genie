import {readFileSync} from 'node:fs';

export const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
const variants:Record<string,string>={dosann:'dosa',dosaaa:'dosa',dossa:'dosa',dosaa:'dosa',biriyani:'biryani',biryanii:'biryani',biryni:'biryani',biryanee:'biryani',idlee:'idli',idly:'idli',mealss:'meals',mealsss:'meals',piza:'pizza',pizzza:'pizza',burgur:'burger',chiken:'chicken',chickenn:'chicken',panir:'paneer',paneeer:'paneer',chapathi:'chapati',parota:'parotta',jamoon:'jamun',icecrem:'ice cream',noodels:'noodles',fride:'fried',dosas:'dosa',idlis:'idli',biryanis:'biryani',burgers:'burger',pizzas:'pizza',brownies:'brownie',curries:'curry',thalis:'thali',sweets:'sweet',noodles:'noodles',veg:'vegetarian',nonveg:'non vegetarian'};
export function distance(a:string,b:string){
 const d=Array.from({length:a.length+1},(_,i)=>Array.from({length:b.length+1},(_,j)=>i===0?j:j===0?i:0));
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
  d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+Number(a[i-1]!==b[j-1]));
  if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
 }return d[a.length][b.length];
}
// Each official base dish has an explicit primary category and searchable tags.
const groups:Record<string,Record<string,string>>={
 dosa:{'Masala Dosa':'masala dosa','Mysore Masala Dosa':'mysore masala dosa'},
 idli:{'Idli Sambar':'idli sambar breakfast'},
 vada:{'Medu Vada':'medu vada breakfast snack'},
 upma:{'Rava Upma':'rava upma breakfast'},
 biryani:{'Egg Biryani':'egg biryani','Hyderabadi Chicken Biryani':'hyderabadi chicken biryani','Mutton Biryani':'mutton biryani','Paneer Biryani':'paneer biryani','Veg Dum Biryani':'vegetarian veg dum biryani'},
 rice:{'Jeera Rice':'jeera rice','Lemon Rice':'lemon rice','Millet Khichdi':'millet khichdi rice meal'},
 'fried rice':{'Egg Fried Rice':'egg fried rice','Schezwan Fried Rice':'schezwan fried rice'},
 noodles:{'Veg Hakka Noodles':'vegetarian veg hakka noodles'},
 meals:{'Veg Thali (Coastal)':'vegetarian veg thali meals coastal'},
 curry:{'Butter Chicken':'butter chicken chicken','Chettinad Chicken':'chettinad chicken chicken','Dal Makhani':'dal makhani','Kadai Paneer':'kadai paneer','Paneer Butter Masala':'paneer butter masala','Rogan Josh':'rogan josh mutton','Prawn Curry':'prawn curry seafood shellfish','Crab Masala':'crab masala seafood shellfish'},
 bread:{'Aloo Paratha':'aloo paratha bread','Chole Bhature':'chole bhature meal'},
 snacks:{'Chicken Kathi Roll':'chicken kathi roll','Dabeli':'dabeli','Pav Bhaji':'pav bhaji meal','Vada Pav':'vada pav','Pani Puri':'pani puri chaat','Bhel Puri':'bhel puri chaat','Sprouts Chaat':'sprouts chaat'},
 'wok dishes':{'Chilli Paneer':'chilli paneer','Kung Pao Chicken':'kung pao chicken chicken','Veg Manchurian':'vegetarian veg manchurian'},
 desserts:{'Chocolate Brownie':'chocolate brownie cake','Fruit Custard':'fruit custard','Gulab Jamun':'gulab jamun indian sweet','Peanut Chikki':'peanut chikki indian sweet','Rasmalai':'rasmalai indian sweet'},
 salad:{'Paneer Tikka Salad':'paneer tikka salad','Quinoa Salad':'quinoa salad'},
 bowls:{'Grilled Chicken Bowl':'grilled chicken bowl chicken'},
 seafood:{'Fish Fry':'fish fry seafood'}
};
const root='data/official/twiggy_genie_v1/';
type RawDish={id:string;name:string;restaurant_id:string;veg_type:string;jain_friendly:boolean;allergens:string[];spice_level:number;price:number};
type RawRestaurant={id:string;cuisine:string;city:string};
const rs=JSON.parse(readFileSync(root+'restaurants.json','utf8')) as RawRestaurant[];
const ds=JSON.parse(readFileSync(root+'dishes.json','utf8')) as RawDish[];
const rmap=new Map(rs.map(r=>[r.id,r]));
const definitions=new Map(Object.entries(groups).flatMap(([category,items])=>Object.entries(items).map(([name,tags])=>[normalize(name),{category,tags}] as const)));
const categorySynonyms:Record<string,string[]>={
 dosa:['dosas'],idli:['idli sambar','idlis'],vada:['medu vada'],upma:['rava upma'],
 biryani:['biriyani'],rice:['rice dishes'],'fried rice':['fried rice'],
 noodles:['hakka noodles'],meals:['meal','meals','thali'],curry:['curries'],
 bread:['indian bread'],snacks:['snack','street food'], 'wok dishes':['indo chinese'],
 desserts:['dessert','sweets'],salad:['salads'],bowls:['bowl'],seafood:['fish']
};
export const foodIndex=ds.map(d=>{
 const base=d.name.replace(/ \((Regular|Large|Special|Combo)\)$/i,'');
 const def=definitions.get(normalize(base)),r=rmap.get(d.restaurant_id)!;
 const category=def?.category??'review';
 return {id:d.id,originalName:d.name,normalizedName:normalize(d.name),baseName:normalize(base),category,
  subcategory:normalize(base),cuisine:r.cuisine,keywords:[...new Set(normalize((def?.tags??'')+' '+base+' '+category).split(' '))],
  synonyms:categorySynonyms[category]??[],diet:d.veg_type,jainFriendly:d.jain_friendly,allergens:d.allergens,spiceLevel:d.spice_level,price:d.price,
  restaurantId:d.restaurant_id,city:r.city,review:!def};
});
export const foodById=new Map(foodIndex.map(d=>[d.id,d]));
const extra=['meals','meal','lunch','dinner','thali','dosa','idli','vada','upma','biryani','chicken biryani','veg biryani','vegetarian biryani','rice','fried rice','noodles','pizza','burger','sandwich','tacos','taco','chicken tacos','burrito','sushi','pasta','ramen','shawarma','momos','momo','chaat','snacks','breakfast','tiffin','curry','roti','chapati','parotta','paneer','chicken','mutton','seafood','desserts','dessert','indian sweet','sweet','cake','brownie','custard','ice cream','beverages','salad','food'];
const phrases=new Set([...definitions.keys(),...extra,...Object.values(groups).flatMap(g=>Object.values(g).map(normalize))]);
const vocab=new Set([...phrases].flatMap(p=>p.split(' ')));
const phraseAliases:Record<string,string>={meals:'meals',meal:'meals',lunch:'meals',dinner:'meals',dessert:'desserts',sweet:'indian sweet',sweets:'indian sweet',tiffin:'tiffin',breakfast:'breakfast',veg:'vegetarian'};
export function correctFoodText(text:string){
 return normalize(text).split(' ').map(w=>{
  if(variants[w])return variants[w];
  if(vocab.has(w)||w.length<5||w.length>20)return w;
  const matches=[...vocab].filter(v=>Math.abs(v.length-w.length)<=1&&distance(v,w)<=1);
  return matches.length===1?matches[0]:w;
 }).join(' ');
}
function has(text:string,phrase:string){return (' '+text+' ').includes(' '+phrase+' ')}
export function foodMatches(d:typeof foodIndex[number],phrase:string){
 const p=phraseAliases[phrase]??phrase;
 const tags=new Set(d.keywords);
 if(p==='meals')return d.category==='meals';
 if(p==='thali')return d.category==='meals';
 if(p==='vada')return d.category==='vada';
 if(p==='tiffin'||p==='breakfast')return ['dosa','idli','vada','upma'].includes(d.category);
 if(p==='desserts')return d.category==='desserts';
 if(p==='indian sweet')return d.category==='desserts'&&tags.has('indian')&&tags.has('sweet');
 if(p==='snacks')return d.category==='snacks'||d.category==='vada';
 if(p==='curry')return d.category==='curry';
 if(p==='seafood')return tags.has('seafood');
 if(p==='food')return true;
 // A multiword request requires every token, including protein and modifiers.
 return p.split(' ').every(t=>tags.has(t));
}
export function findFoodPhrase(text:string):string|undefined{
 return [...phrases].sort((a,b)=>b.split(' ').length-a.split(' ').length||b.length-a.length)
  .find(p=>has(text,p));
}
export function catalogueClassification(){
 return {total:foodIndex.length,classified:foodIndex.filter(d=>!d.review).length,review:foodIndex.filter(d=>d.review).map(d=>d.id)};
}
