import {db,profile,compatible,eta,fail,getCart,Fault} from './core.js';
import {correctFoodText,normalize,foodById,foodMatches,findFoodPhrase} from './food-search.js';
import {resolveRestaurantId,presentationName} from './presentation.js';
import {searchFood} from './food-service.js';
import type {FoodState} from './food-intent.js';

export type RequestedFood={dishName:string;quantity:number};
const baseName=(s:string)=>correctFoodText(s.replace(/ \((Regular|Large|Special|Combo)\)$/i,''));
const broad=new Set(['food','something','jain food','jain friendly food','vegetarian food','vegetarian','meals','meal']);
const delegated=(name:string)=>broad.has(normalize(name))||
 /^(?:something|anything|a meal|food)(?: (?:spicy|vegetarian|veg|jain friendly|healthy|quick))+$/.test(normalize(name));
export async function resolveOrderFood(userId:string,items:RequestedFood[],state:FoodState,
 selection:'default'|'price'|'rating'='default',restaurant?:string){
 const p=await profile(userId),cart=await getCart(userId);
 if(state.city&&state.city!==p.city)return fail('CITY','Change your delivery city before ordering');
 if(state.unknownExclusion)return fail('SAFETY','I cannot verify the requested restrictions');
 if(!items.length||items.length>10)return fail('ITEMS','Please specify the food to order');
 const requestedRestaurant=restaurant?resolveRestaurantId(restaurant):undefined;
 const cartRestaurant=cart.items[0]?.dish.restaurantId;
 const rows=await db.dish.findMany({where:{available:true,restaurant:{city:p.city,isOpen:true}},include:{restaurant:true}});
 const candidates:typeof rows[]=[];
 for(const item of items){
  const name=baseName(item.dishName);
  const generic=delegated(item.dishName);
  let ids:Set<string>;
  if(generic){
   const result=await searchFood(userId,{...state,food:state.food??'food'},3000);
   ids=new Set(result.rankedIds??[]);
  }else{
   const phrase=findFoodPhrase(name);
   if(!phrase||phrase!==name)return fail('DISH','I could not identify the exact dish '+item.dishName+'. Please specify its name.');
   const exact=rows.filter(d=>baseName(d.name)===name);
   const specific=name.includes(' ');
   const aliases:Record<string,string[]>={'chicken biryani':['hyderabadi chicken biryani'],'veg biryani':['veg dum biryani'],
    'vegetarian biryani':['veg dum biryani'],'veg thali':['veg thali coastal']};
   const matched=exact.length?exact:rows.filter(d=>{
    const meta=foodById.get(d.id);
    return !!meta&&(specific?(aliases[name]??[]).includes(baseName(d.name)):foodMatches(meta,name));
   });
   ids=new Set(matched.map(d=>d.id));
  }
  const eligible=rows.filter(d=>ids.has(d.id)&&compatible(d,p)&&compatible(d,{diet:state.diet??'nonveg',allergens:state.allergens})&&
   (state.diet!=='nonveg'||d.vegType==='nonveg')&&
   !state.excluded.some(x=>x==='meat'?d.vegType==='nonveg':!!foodById.get(d.id)&&foodMatches(foodById.get(d.id)!,x))&&
   (!state.maxPrice||d.price<=state.maxPrice*100)&&(!state.minPrice||d.price>=state.minPrice*100)&&
   (!state.cuisine||d.restaurant.cuisine===state.cuisine)&&(!state.maxEta||eta(d.prepMinutes,d.restaurant,p)<=state.maxEta)&&
   (!state.minSpice||d.spiceLevel>=state.minSpice)&&(!state.maxSpice||d.spiceLevel<=state.maxSpice)&&
   (!requestedRestaurant||d.restaurantId===requestedRestaurant||presentationName(d.restaurantId).toLowerCase()===restaurant?.toLowerCase()));
  if(!eligible.length)return fail('UNAVAILABLE','No available '+item.dishName+' matches your city and restrictions. Would you like an alternative?');
  candidates.push(eligible);
 }
 const common=[...new Set(candidates[0].map(d=>d.restaurantId))].filter(id=>candidates.every(list=>list.some(d=>d.restaurantId===id)));
 if(!common.length)return fail('RESTAURANT','These dishes are not available from one restaurant. Please order them separately.');
 if(cartRestaurant&&!common.includes(cartRestaurant))return fail('RESTAURANT','Your cart contains food from another restaurant. Review or clear it before ordering.');
 const compare=(a:typeof rows[number],b:typeof rows[number])=>
  (selection==='price'?a.price-b.price:selection==='rating'?b.rating-a.rating:
   (b.rating-a.rating)||(b.restaurant.rating-a.restaurant.rating)||(eta(a.prepMinutes,a.restaurant,p)-eta(b.prepMinutes,b.restaurant,p))||(a.price-b.price))||
  b.restaurant.rating-a.restaurant.rating||a.price-b.price||a.id.localeCompare(b.id);
 const groups=common.filter(id=>!cartRestaurant||id===cartRestaurant).map(id=>{
  const dishes=candidates.map(list=>list.filter(d=>d.restaurantId===id).sort(compare)[0]);
  return {id,dishes,score:dishes.reduce((s,d,i)=>s+d.price*items[i].quantity,0),rating:dishes.reduce((s,d)=>s+d.rating,0)};
 }).filter(g=>cart.subtotal+g.score+2900<=Math.min(p.budget,state.totalBudget??Infinity)*100);
 if(!groups.length)return fail('BUDGET','The selected items exceed your order budget.');
 groups.sort((a,b)=>selection==='price'?a.score-b.score||b.rating-a.rating:
  b.rating-a.rating||compare(a.dishes[0],b.dishes[0])||a.id.localeCompare(b.id));
 const chosen=groups[0];
 const total=cart.subtotal+chosen.score+2900;
 if(total>Math.min(p.budget,state.totalBudget??Infinity)*100)return fail('BUDGET','The selected items exceed your order budget.');
 return chosen.dishes.map((d,i)=>({dishId:d.id,quantity:items[i].quantity}));
}

// Recovery searches retain dietary, allergen, city, profile and cart restrictions.
// Each proposal changes exactly one requested commercial constraint or preference.
export async function inspectOrderRecovery(userId:string,items:RequestedFood[],state:FoodState,selection:'default'|'price'|'rating'='default',restaurant?:string){
 const p=await profile(userId),c=await getCart(userId);
 const rows=await db.dish.findMany({include:{restaurant:true}});
 let candidates=rows;
 const counts:Record<string,number>={total:candidates.length};
 const filter=(stage:string,predicate:(d:typeof rows[number])=>boolean)=>{
  candidates=candidates.filter(predicate);counts[stage]=candidates.length;
 };
 filter('city',d=>d.restaurant.city===p.city);
 filter('open',d=>d.available&&d.restaurant.isOpen&&(!restaurant||d.restaurantId===resolveRestaurantId(restaurant)));
 filter('profile_and_diet',d=>compatible(d,p)&&compatible(d,{diet:state.diet??'nonveg',allergens:[]})&&
  (state.diet!=='nonveg'||d.vegType==='nonveg'));
 filter('allergens',d=>!state.unknownExclusion&&compatible(d,{diet:'nonveg',allergens:state.allergens}));
 filter('category',d=>(!state.food||state.food==='food'||!!foodById.get(d.id)&&foodMatches(foodById.get(d.id)!,state.food!))&&
  !state.excluded.some(x=>x==='meat'?d.vegType==='nonveg':!!foodById.get(d.id)&&foodMatches(foodById.get(d.id)!,x))&&
  (!state.cuisine||d.restaurant.cuisine===state.cuisine));
 filter('budget',d=>(!state.maxPrice||d.price<=state.maxPrice*100)&&(!state.minPrice||d.price>=state.minPrice*100)&&
  c.subtotal+d.price*(items[0]?.quantity??1)+2900<=Math.min(p.budget,state.totalBudget??Infinity)*100);
 filter('spice',d=>(!state.minSpice||d.spiceLevel>=state.minSpice)&&(!state.maxSpice||d.spiceLevel<=state.maxSpice));
 filter('eta',d=>!state.maxEta||eta(d.prepMinutes,d.restaurant,p)<=state.maxEta);
 const variants:{label:string;state:FoodState}[]=[];
 if(state.maxEta)variants.push({label:'up to '+(state.maxEta+10)+' minutes',state:{...state,maxEta:state.maxEta+10}});
 if(state.totalBudget||state.maxPrice){
  const next={...state};
  if(next.totalBudget)next.totalBudget+=Math.max(50,Math.ceil(next.totalBudget*.2));
  else if(next.maxPrice)next.maxPrice+=Math.max(50,Math.ceil(next.maxPrice*.2));
  variants.push({label:'a higher budget of ₹'+(next.totalBudget??next.maxPrice),state:next});
 }
 if(state.minSpice&&state.minSpice>1)variants.push({label:'a less spicy dish',state:{...state,minSpice:state.minSpice-1}});
 const alternatives:{label:string;state:FoodState;dishId:string;name:string;price:number;eta:number;restaurant:string}[]=[];
 for(const variant of variants){
  try{
   const resolved=await resolveOrderFood(userId,items,variant.state,selection,restaurant);
   const dish=await db.dish.findUnique({where:{id:resolved[0].dishId},include:{restaurant:true}});
   if(dish)alternatives.push({...variant,dishId:dish.id,name:dish.name,price:dish.price,
    eta:eta(dish.prepMinutes,dish.restaurant,p),restaurant:dish.restaurant.name});
  }catch(e){if(!(e instanceof Fault))throw e;}
 }
 return {counts,alternatives};
}
