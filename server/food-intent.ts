import {z} from 'zod';
import {correctFoodText,findFoodPhrase} from './food-search.js';
import {cities,dietSchema} from './core.js';
import type {SemanticIntent} from './semantic-intent.js';
export const foodStateSchema=z.object({
 food:z.string().max(100).optional(),excluded:z.array(z.string().max(60)).max(12).default([]),
 occasion:z.enum(['breakfast','lunch','dinner','snack']).optional(),
 style:z.enum(['light','filling','healthy','sweet']).optional(),
 allergens:z.array(z.string().max(60)).max(12).default([]),unknownExclusion:z.boolean().default(false),
 diet:dietSchema.optional(),city:z.enum(cities).optional(),minPrice:z.number().positive().optional(),
 cuisine:z.enum(['South Indian','North Indian','Chinese','Biryani','Street Food','Healthy','Desserts','Seafood']).optional(),
 maxEta:z.number().int().positive().optional(),totalBudget:z.number().positive().optional(),
 maxPrice:z.number().positive().optional(),maxSpice:z.number().int().min(1).max(5).optional(),
 minSpice:z.number().int().min(1).max(5).optional(),sort:z.enum(['rating','price','eta']).default('rating')
}).strict();
export type FoodState=z.infer<typeof foodStateSchema>;
const allergenWords:Record<string,string>={peanut:'peanut',peanuts:'peanut',groundnut:'peanut',groundnuts:'peanut',nuts:'nuts',nut:'nuts',dairy:'dairy',milk:'dairy',gluten:'gluten',egg:'egg',eggs:'egg',shellfish:'shellfish',shrimp:'shellfish',soy:'soy',soya:'soy',sesame:'sesame'};
export function interpretFood(text:string,previous?:FoodState){
 const clean=correctFoodText(text);
 const excluded:string[]=[],allergens:string[]=[];let unknownExclusion=false;
 for(const m of clean.matchAll(/\b(peanuts?|groundnuts?|nuts?|dairy|milk|gluten|eggs?|shellfish|shrimp|soy|soya|sesame) free\b/g)){
  allergens.push(allergenWords[m[1]]??'unknown');
 }
 for(const m of clean.matchAll(/\b(?:without|avoid|no|allergic to|allergy to|allergies to)\s+([a-z]+(?:\s+and\s+[a-z]+)*)/g)){
  for(const word of m[1].split(/\s+and\s+/))if(allergenWords[word])allergens.push(allergenWords[word]);
 }
 const positive=clean.replace(/\b(?:without|except|excluding|avoid|no|not|allergic to|allergy to|allergies to|don t recommend|do not recommend|don t want)\s+(.+?)(?=\b(?:under|below|above|with|but|in|from|please|chahiye|kavali|and|only|add|karo)\b|$)/g,(_,part:string)=>{
  const word=part.trim().split(' ')[0];
  if(word==='spicy'){return ' __mild__ '}
  if(allergenWords[word])allergens.push(allergenWords[word]);
  else{
   const f=findFoodPhrase(part);
   if(f)excluded.push(f);
   else if(word && !['meat','seafood'].includes(word))unknownExclusion=true;
   else if(word)excluded.push(word);
  }
  return ' ';
 });
 const phrase=findFoodPhrase(positive.replace(/\bnon vegetarian\b/g,'nonveg'));
 const occasion=phrase==='lunch'||phrase==='dinner'||phrase==='breakfast'?phrase:undefined;
 const food=occasion?undefined:phrase;
 const action=/\b(add|remove|replace|cart|order|confirm|checkout|track|cancel|quantity|set|place|preview|more|first|second|last)\b/.test(positive);
 const reset=/\b(start over|new search|clear filters|reset filters)\b/.test(clean);
 const followup=/\b(under|below|above|over|budget|cheapest|fastest|quickest|rated|rating|best|vegetarian|non vegetarian|jain|eggetarian|mild|spicy|hot|without|except|excluding|avoid|no|not|again|more|only|cuisine)\b/.test(clean);
 const filterOnly=!food&&!occasion&&!!(previous?.food||previous?.occasion)&&followup&&!reset;
 const state=previous&&!reset&&filterOnly?foodStateSchema.parse(previous):foodStateSchema.parse({});
 if(food)state.food=food;
 if(occasion)state.occasion=occasion;
 state.excluded=[...new Set([...state.excluded,...excluded])];
 state.allergens=[...new Set([...state.allergens,...allergens])];
 state.unknownExclusion ||= unknownExclusion;
 if(/\b(jain|jain friendly)\b/.test(positive))state.diet='jain';
 else if(/\b(non vegetarian|non veg)\b/.test(clean))state.diet='nonveg';
 else if(/\b(vegetarian|veg)\b/.test(positive))state.diet='veg';
 else if(/\b(eggetarian)\b/.test(positive))state.diet='eggetarian';
 if(/\bvegan\b/.test(positive))state.unknownExclusion=true;
 for(const city of cities)if(clean.includes(city.toLowerCase())||(city==='Bengaluru'&&clean.includes('bangalore')))state.city=city;
 for(const cuisine of ['South Indian','North Indian','Chinese','Biryani','Street Food','Healthy','Desserts','Seafood'] as const){
  const c=cuisine.toLowerCase();
  if(positive.includes(c+' cuisine')||positive.includes(c+' restaurants')||
   (['South Indian','North Indian','Chinese'].includes(cuisine)&&positive.includes(c)))state.cuisine=cuisine;
 }
 const max=clean.match(/\b(?:under|below|upto|up to|at most|budget(?: of)?)\s*(?:rs\s*|inr\s*)?(\d{1,6})\b/);
 const min=clean.match(/\b(?:above|over|at least|minimum)\s*(?:rs\s*|inr\s*)?(\d{1,6})\b/);
 if(max)state.maxPrice=Number(max[1]);if(min)state.minPrice=Number(min[1]);
 if(max&&/\b(total|entire order|order under|order below|order budget|order something|a dessert|a vegetarian dinner|a meal)\b/.test(clean)){
  state.totalBudget=Number(max[1]);delete state.maxPrice;
 }
 const eta=clean.match(/\b(?:arrive(?:s)? in|within|under)\s+(\d{1,3})\s*(?:minutes|mins)\b/);
 if(eta)state.maxEta=Number(eta[1]);
 if(/\b(cheapest|cheap|lowest price)\b/.test(clean))state.sort='price';
 else if(/\b(fastest|quickest)\b/.test(clean))state.sort='eta';
 else if(/\b(highest rated|best rated|best|rating)\b/.test(clean))state.sort='rating';
 if(/\b(spicy|hot)\b/.test(positive))state.minSpice=4;
 if(/\b(mild|no spicy|not spicy)\b/.test(clean)||positive.includes('__mild__'))state.maxSpice=2;
 return {state,food,action,clean,filterOnly};
}
export function applySemanticIntent(text:string,previous:FoodState|undefined,semantic:SemanticIntent){
 const parsed=interpretFood(text,semantic.context==='refine'?previous:undefined);
 let state=parsed.state;
 if(semantic.context==='refine'&&previous&&parsed.food){
  state={...previous,...state,excluded:[...new Set([...previous.excluded,...state.excluded])],
   allergens:[...new Set([...previous.allergens,...state.allergens])],
   unknownExclusion:previous.unknownExclusion||state.unknownExclusion,
   sort:/\b(cheapest|cheap|lowest price|fastest|quickest|rated|rating|best)\b/.test(parsed.clean)?state.sort:previous.sort};
  delete state.occasion;delete state.style;
 }
 if(semantic.context==='new'||semantic.context==='reset'){
  // Fresh discovery must never inherit earlier temporary restrictions.
  if(semantic.occasion){state.occasion=semantic.occasion;delete state.food;}
 }
 if(semantic.food&&!state.food&&!state.occasion&&!semantic.occasion){
  const requested=correctFoodText(semantic.food);
  if(findFoodPhrase(requested)===requested)state.food=requested;
  else state.unknownExclusion=true;
 }
 if(semantic.occasion&&!state.food)state.occasion=semantic.occasion;
 if(semantic.style)state.style=semantic.style;
 if(semantic.diet&&(!state.diet||semantic.diet==='jain'))state.diet=semantic.diet;
 const normalizedExcluded=semantic.excluded.map(x=>correctFoodText(x));
 state.allergens=[...new Set([...state.allergens,...semantic.allergens,...normalizedExcluded.flatMap(x=>allergenWords[x]?[allergenWords[x]]:[])])];
 state.excluded=[...new Set([...state.excluded,...normalizedExcluded.filter(x=>!allergenWords[x])])];
 if(state.allergens.length>12||state.excluded.length>12){state.unknownExclusion=true;state.allergens=state.allergens.slice(0,12);state.excluded=state.excluded.slice(0,12);}
 if(state.excluded.some(x=>!['meat','seafood'].includes(x)&&findFoodPhrase(correctFoodText(x))!==correctFoodText(x)))state.unknownExclusion=true;
 if(semantic.minSpice)state.minSpice=Math.max(state.minSpice??1,semantic.minSpice);
 if(semantic.maxSpice)state.maxSpice=Math.min(state.maxSpice??5,semantic.maxSpice);
 if(semantic.maxPrice&&!state.totalBudget)state.maxPrice=Math.min(state.maxPrice??Infinity,semantic.maxPrice);
 if(semantic.maxEta)state.maxEta=Math.min(state.maxEta??Infinity,semantic.maxEta);
 if(semantic.totalBudget){
  state.totalBudget=Math.min(state.totalBudget??Infinity,semantic.totalBudget);
  delete state.maxPrice;
 }
 return {...parsed,state:foodStateSchema.parse(state)};
}
