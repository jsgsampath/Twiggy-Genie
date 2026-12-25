import {db,profile,compatible,eta,fail} from './core.js';
import {foodById,foodIndex,foodMatches} from './food-search.js';
import {foodStateSchema,type FoodState} from './food-intent.js';
const occasionCategories:Record<NonNullable<FoodState['occasion']>,string[]>={
 breakfast:['dosa','idli','vada','upma','bread','bowls','salad'],
 lunch:['meals','biryani','rice','fried rice','noodles','curry','bread','bowls','salad','wok dishes'],
 dinner:['meals','biryani','rice','fried rice','noodles','curry','bread','bowls','salad','wok dishes'],
 snack:['snacks','vada','dosa','desserts']
};
const styleCategories:Record<NonNullable<FoodState['style']>,string[]>={
 light:['salad','idli','dosa','upma','bowls','vada'],
 filling:['meals','biryani','rice','fried rice','bread','bowls','noodles','curry'],
 healthy:['salad','bowls','rice','meals'],
 sweet:['desserts']
};
export async function searchFood(userId:string|null,input:FoodState,limit=12){
 const state=foodStateSchema.parse(input);
 const p=userId?await profile(userId):{city:state.city??'Bengaluru',diet:'nonveg',allergens:[] as string[],budget:100000,lat:null,lng:null};
 if(userId&&state.city&&state.city!==p.city)return fail('CITY','Change your delivery city before searching another city',409);
 if(state.unknownExclusion)return {restaurants:[],total:0,uncertain:true};
 const city=state.city??p.city;
 const ids=foodIndex.filter(d=>d.city===city&&!d.review&&(!state.food||foodMatches(d,state.food))&&
  (!state.occasion||occasionCategories[state.occasion].includes(d.category))&&
  (!state.style||styleCategories[state.style].includes(d.category))).map(d=>d.id);
 const rows=await db.dish.findMany({where:{id:{in:ids},available:true,restaurant:{city,isOpen:true,...(state.cuisine?{cuisine:state.cuisine}:{})}},include:{restaurant:true}});
 const excluded=(id:string,vegType:string)=>state.excluded.some(x=>{
  if(x==='meat')return vegType==='nonveg';
  const meta=foodById.get(id);
  return !!meta&&foodMatches(meta,x);
 });
 const matches=rows.filter(d=>compatible(d,p)&&compatible(d,{diet:state.diet??'nonveg',allergens:state.allergens})&&
  (state.diet!=='nonveg'||d.vegType==='nonveg')&&!excluded(d.id,d.vegType)&&
  (!state.minPrice||d.price>=state.minPrice*100)&&(!state.maxPrice||d.price<=state.maxPrice*100)&&
  d.price+2900<=Math.min(p.budget,state.totalBudget??Infinity)*100&&(!state.minSpice||d.spiceLevel>=state.minSpice)&&(!state.maxSpice||d.spiceLevel<=state.maxSpice))
  .map(d=>({...d,eta:eta(d.prepMinutes,d.restaurant,p)}));
 if(state.maxEta)for(let i=matches.length-1;i>=0;i--)if(matches[i].eta>state.maxEta)matches.splice(i,1);
 matches.sort((a,b)=>(state.sort==='price'?a.price-b.price:state.sort==='eta'?a.eta-b.eta:b.rating-a.rating)||
  b.restaurant.rating-a.restaurant.rating||a.id.localeCompare(b.id));
 const grouped=new Map<string,{id:string;name:string;city:string;cuisine:string;rating:number;isOpen:boolean;priceBand:number;imagePath:string|null;description:string;eta:number;dishes:typeof matches}>();
 for(const d of matches.slice(0,limit)){
  const r=d.restaurant;
  if(!grouped.has(r.id))grouped.set(r.id,{...r,eta:d.eta,dishes:[]});
  grouped.get(r.id)!.dishes.push(d);
 }
 return {restaurants:[...grouped.values()],rankedIds:matches.slice(0,limit).map(d=>d.id),total:matches.length,uncertain:false};
}
