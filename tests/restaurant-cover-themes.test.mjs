import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {restaurantTheme} from '../scripts/restaurant-cover-themes.mjs';
const overrides=JSON.parse(readFileSync('data/restaurant-photo-overrides.json','utf8'));
const reviewed=JSON.parse(readFileSync('data/restaurant-reviewed-photos.json','utf8'));
const restaurants=JSON.parse(readFileSync('data/official/twiggy_genie_v1/restaurants.json','utf8'));
const dishes=JSON.parse(readFileSync('data/official/twiggy_genie_v1/dishes.json','utf8'));
const registry=JSON.parse(readFileSync('data/image-registry.json','utf8'));
describe('restaurant cover selection',()=>{
 it.each([
  ['Biryani Express 31','Desserts','biryani'],
  ['Chaat Hub 1','South Indian','chaat'],
  ['Sweet Corner 85','South Indian','sweets'],
  ['Tadka Cafe 73','North Indian','curry'],
  ['Dosa Cafe','Desserts','dosa'],['Idli House','Seafood','idli'],
  ['Pizza House','Desserts','pizza'],['Burger House','Healthy','burger'],['Bakery','Chinese','bakery']
 ])('uses the name %s before cuisine', (name,cuisine,theme)=>{
  expect(restaurantTheme({id:'test',name,cuisine},[{name:'Fruit Custard'}])).toBe(theme);
 });
 it('uses explicit overrides before the name, menu or cuisine',()=>{
  expect(restaurantTheme({id:'R031',name:'Biryani Express 31',cuisine:'Desserts'},[],{R031:'biryani'})).toBe('biryani');
  expect(restaurantTheme({id:'test',name:'Biryani House',cuisine:'Desserts'},[],{test:'chaat'})).toBe('chaat');
  expect(overrides.R001.theme).toBe('chaat');
  expect(overrides.R031.theme).toBe('biryani');
  expect(overrides.R085.theme).toBe('sweets');
 });
 it('uses menu before cuisine for generic names',()=>{
  expect(restaurantTheme({id:'test',name:'Urban Kitchen',cuisine:'Desserts'},[{name:'Chicken Biryani'}])).toBe('biryani');
  expect(restaurantTheme({id:'test',name:'Urban Kitchen',cuisine:'Seafood'})).toBe('seafood');
 });
 it('covers all official restaurants with distinct, correctly themed assignments',()=>{
  const assignments=new Map([...Object.entries(overrides),...reviewed.map(x=>[x.id,x]),['R073',{theme:'curry'}]]);
  expect(assignments.size).toBe(restaurants.length);
  const paths=new Set(),sources=new Set();
  for(const r of restaurants){
   const assignment=assignments.get(r.id);
   expect(assignment?.theme,r.id).toBe(restaurantTheme(r,dishes.filter(d=>d.restaurant_id===r.id)));
   const entry=registry.find(e=>e.entityType==='restaurant'&&e.entityId===r.id);
   expect(entry?.verification,r.id).toBe('verified');
   expect(paths.has(entry.localPath),r.id).toBe(false);
   expect(sources.has(entry.source),r.id).toBe(false);
   paths.add(entry.localPath);sources.add(entry.source);
  }
 });
});
