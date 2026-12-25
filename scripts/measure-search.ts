import {writeFile,mkdir} from 'node:fs/promises';
await mkdir('reports',{recursive:true});
import {db,cities} from '../server/core.js';
import {interpretFood} from '../server/food-intent.js';
import {foodById,foodMatches} from '../server/food-search.js';
import {searchFood} from '../server/food-service.js';
const labels:[string,string,RegExp][]=[
 ['dosa','dosa',/Dosa/],['dosann','dosa',/Dosa/],['dosaaa','dosa',/Dosa/],['dossa','dosa',/Dosa/],
 ['idli','idli',/Idli/],['idlee','idli',/Idli/],['idly','idli',/Idli/],
 ['biryani','biryani',/Biryani/],['biriyani','biryani',/Biryani/],['biryni','biryani',/Biryani/],
 ['biryanii','biryani',/Biryani/],['biryanee','biryani',/Biryani/],
 ['chicken biryani','chicken biryani',/Chicken Biryani/],['chiken biryani','chicken biryani',/Chicken Biryani/],
 ['meals','meals',/Veg Thali/],['mealss','meals',/Veg Thali/],['mealsss','meals',/Veg Thali/],
 ['masala dosa','masala dosa',/Masala Dosa/],['mysore masala dosa','mysore masala dosa',/Mysore Masala Dosa/],
 ['veg biryani','vegetarian biryani',/Veg Dum Biryani/],['pizza','pizza',/NEVER MATCH/],['piza','pizza',/NEVER MATCH/],
 ['burger','burger',/NEVER MATCH/],['burgur','burger',/NEVER MATCH/],['gulab jamoon','gulab jamun',/Gulab Jamun/],
 ['fruit custard','fruit custard',/Fruit Custard/],['chocolate brownie','chocolate brownie',/Chocolate Brownie/],
 ['naku dosa kavali','dosa',/Dosa/],['biryani chupinchu','biryani',/Biryani/],['dosa chahiye','dosa',/Dosa/]
];
const dishes=await db.dish.findMany({where:{available:true,restaurant:{isOpen:true}},include:{restaurant:true}});
const misspellings=new Set(['dosann','dosaaa','dossa','idlee','idly','biriyani','biryni','biryanii','biryanee','chiken biryani','mealss','mealsss','piza','burgur','gulab jamoon']);
let typoCorrect=0;
let correct=0,returned=0,relevant=0,candidateExpected=0,candidateFound=0;
const failures:string[]=[];
for(const [query,food,pattern] of labels){
 const parsed=interpretFood(query).state;
 if(parsed.food===food){correct++;if(misspellings.has(query))typoCorrect++;}else failures.push(query+' parsed as '+parsed.food);
 for(const city of cities){
  const result=await searchFood(null,{...parsed,city});
  const ids=result.rankedIds??[];
  const expected=dishes.filter(d=>d.restaurant.city===city&&pattern.test(d.name));
  const expectedIds=new Set(expected.map(d=>d.id));
  returned+=ids.length;relevant+=ids.filter(id=>expectedIds.has(id)).length;
  const actual=dishes.filter(d=>d.restaurant.city===city&&!!foodById.get(d.id)&&foodMatches(foodById.get(d.id)!,parsed.food??''));
  candidateExpected+=expected.length;candidateFound+=actual.filter(d=>expectedIds.has(d.id)).length;
  if(ids.some(id=>!expectedIds.has(id)))failures.push(query+' / '+city+' irrelevant result');
 }
}
const report={labels:labels.length,correctIntents:correct,correctionAccuracy:correct/labels.length,
 typoLabels:misspellings.size,typoCorrect,typoAccuracy:typoCorrect/misspellings.size,
 citySearches:labels.length*cities.length,returned,relevant,precision:returned?relevant/returned:null,
 matchingCandidates:candidateFound,expectedCandidates:candidateExpected,candidateRecall:candidateFound/candidateExpected,
 displayedRecall:relevant/candidateExpected,displayLimit:12,failures};
await writeFile('reports/genie-search-metrics.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));await db.$disconnect();
