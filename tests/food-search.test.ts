import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import {db,cities} from '../server/core.js';
import {interpretFood,foodStateSchema} from '../server/food-intent.js';
import {catalogueClassification,foodIndex} from '../server/food-search.js';
import {searchFood} from '../server/food-service.js';

// Independent, name-based expectations against the seeded official catalogue.
const categories:[string,RegExp][]=[
 ['meals',/Veg Thali/],['dosa',/Dosa/],['idli',/Idli/],['vada',/Medu Vada/],
 ['upma',/Upma/],['biryani',/Biryani/],['chicken biryani',/Chicken Biryani/],
 ['vegetarian biryani',/Veg Dum Biryani/],['rice',/Rice|Khichdi/],
 ['fried rice',/Fried Rice/],['noodles',/Noodles/],['curry',/Butter Chicken|Chettinad Chicken|Dal Makhani|Kadai Paneer|Paneer Butter Masala|Rogan Josh|Prawn Curry|Crab Masala/],
 ['paneer',/Paneer/],['chicken',/Chicken/],['mutton',/Mutton|Rogan Josh/],
 ['seafood',/Fish Fry|Crab Masala|Prawn Curry/],
 ['desserts',/Chocolate Brownie|Fruit Custard|Gulab Jamun|Peanut Chikki|Rasmalai/],
 ['fruit custard',/Fruit Custard/],['chocolate brownie',/Chocolate Brownie/],
 ['gulab jamun',/Gulab Jamun/],['salad',/Salad/],['pizza',/NEVER MATCH/],
 ['burger',/NEVER MATCH/],['masala dosa',/Masala Dosa/],['mysore masala dosa',/Mysore Masala Dosa/],
 ['indian sweet',/Gulab Jamun|Peanut Chikki|Rasmalai/]
];
let dishes:Awaited<ReturnType<typeof load>>;
async function load(){return db.dish.findMany({include:{restaurant:true}})}
beforeAll(async()=>{dishes=await load()},30000);
afterAll(async()=>{await db.$disconnect()});
describe('official catalog classification',()=>{
 it('classifies every official ID once',()=>{
  expect(catalogueClassification()).toEqual({total:3000,classified:3000,review:[]});
  expect(new Set(foodIndex.map(d=>d.id)).size).toBe(3000);
 });
});
describe('strict database search in every city',()=>{
 for(const city of cities)for(const [food,pattern] of categories){
  it(city+' / '+food,async()=>{
   const result=await searchFood(null,foodStateSchema.parse({city,food}));
   const expected=dishes.filter(d=>d.available&&d.restaurant.isOpen&&d.restaurant.city===city&&pattern.test(d.name))
    .sort((a,b)=>b.rating-a.rating||b.restaurant.rating-a.restaurant.rating||a.id.localeCompare(b.id));
   expect(result.total).toBe(expected.length);
   expect(result.rankedIds).toEqual(expected.slice(0,12).map(d=>d.id));
   for(const r of result.restaurants)for(const d of r.dishes){
    expect(r.city).toBe(city);expect(pattern.test(d.name)).toBe(true);
   }
  },15000);
 }
});
describe('combined filters and ranking in every city',()=>{
 const filters=[
  {diet:'veg',food:'dosa',pattern:/Dosa/},
  {diet:'jain',food:'meals',pattern:/Veg Thali/},
  {diet:'eggetarian',food:'biryani',pattern:/Biryani/},
  {diet:'nonveg',food:'chicken',pattern:/Chicken/},
  {allergens:['peanut'],food:'desserts',pattern:/Chocolate Brownie|Fruit Custard|Gulab Jamun|Peanut Chikki|Rasmalai/},
  {maxPrice:250,minPrice:100,food:'biryani',pattern:/Biryani/},
  {minSpice:4,maxPrice:350,food:'chicken',pattern:/Chicken/},
  {maxSpice:2,food:'dosa',pattern:/Dosa/}
 ] as const;
 for(const city of cities)for(const f of filters)for(const sort of ['rating','price'] as const){
  it(city+' / '+JSON.stringify(f)+' / '+sort,async()=>{
   const {pattern,...input}=f;
   const state=foodStateSchema.parse({...input,city,sort});
   const result=await searchFood(null,state);
   const expected=dishes.filter(d=>{
    if(!d.available||!d.restaurant.isOpen||d.restaurant.city!==city||!pattern.test(d.name))return false;
    if(state.diet==='veg'&&d.vegType!=='veg')return false;
    if(state.diet==='jain'&&(d.vegType!=='veg'||!d.jainFriendly))return false;
    if(state.diet==='eggetarian'&&!['veg','egg'].includes(d.vegType))return false;
    if(state.diet==='nonveg'&&d.vegType!=='nonveg')return false;
    if(state.allergens.length&&(!d.allergensKnown||d.allergens.includes('peanut')))return false;
    return (!state.minPrice||d.price>=state.minPrice*100)&&(!state.maxPrice||d.price<=state.maxPrice*100)&&
     (!state.minSpice||d.spiceLevel>=state.minSpice)&&(!state.maxSpice||d.spiceLevel<=state.maxSpice);
   }).sort((a,b)=>(sort==='price'?a.price-b.price:b.rating-a.rating)||b.restaurant.rating-a.restaurant.rating||a.id.localeCompare(b.id));
   expect(result.total).toBe(expected.length);
   expect(result.rankedIds).toEqual(expected.slice(0,12).map(d=>d.id));
  },15000);
 }
});
const regressions:[string,string|undefined,Record<string,unknown>?][]=[
 ['meals','meals'],['mealss','meals'],['mealsss','meals'],['veg meals','meals',{diet:'veg'}],
 ['meals under 150','meals',{maxPrice:150}],['dosa','dosa'],['dosann','dosa'],['dosaaa','dosa'],
 ['dossa','dosa'],['masala dosa','masala dosa'],['mysore masala dosa','mysore masala dosa'],
 ['dosa under 100','dosa',{maxPrice:100}],['dosa not idli','dosa',{excluded:['idli']}],
 ['cheapest dosa','dosa',{sort:'price'}],['highest rated dosa','dosa',{sort:'rating'}],
 ['biryani','biryani'],['biriyani','biryani'],['biryni','biryani'],['chicken biryani','chicken biryani'],
 ['chiken biryani','chicken biryani'],['veg biryani','vegetarian biryani',{diet:'veg'}],
 ['veg biryani under 200','vegetarian biryani',{diet:'veg',maxPrice:200}],
 ['biryani without chicken','biryani',{excluded:['chicken']}],['idli','idli'],['idlee','idli'],['idly','idli'],
 ['fruit custard','fruit custard'],['chocolate brownie','chocolate brownie'],['gulab jamoon','gulab jamun'],
 ['pizza','pizza'],['piza','pizza'],['burger','burger'],['burgur','burger'],
 ['Jain meals','meals',{diet:'jain'}],['Jain food without peanuts','food',{diet:'jain',allergens:['peanut']}],
 ['vegetarian food under 200','food',{diet:'veg',maxPrice:200}],['spicy chicken under 300','chicken',{minSpice:4,maxPrice:300}],
 ['naku dosa kavali','dosa'],['biryani chupinchu','biryani'],['dosa chahiye','dosa'],
 ['add two',undefined],['make it three',undefined],['remove one',undefined],['show my cart',undefined],
 ['confirm my order',undefined],['track my order',undefined],['cancel my order',undefined],
 ['no peanuts',undefined,{allergens:['peanut']}],['anything except pizza',undefined,{excluded:['pizza']}],
 ['meals without sweets','meals',{excluded:['sweet']}],['non vegetarian biryani','biryani',{diet:'nonveg'}]
];
describe('mandatory intent regressions',()=>{
 for(const [query,food,filters] of regressions)it(query,()=>{
  const {state}=interpretFood(query);
  expect(state.food).toBe(food);if(filters)expect(state).toMatchObject(filters);
 });
});
