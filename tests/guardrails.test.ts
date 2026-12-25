import {describe,it,expect} from 'vitest';
import {compatible,eta,allergen} from '../server/core.js';
const dish={vegType:'veg',jainFriendly:false,allergens:['peanut'],allergensKnown:true,available:true};
describe('deterministic guardrails',()=>{
 it('normalizes common allergens',()=>{expect(allergen('Groundnuts')).toBe('peanut');expect(allergen('Tree Nuts')).toBe('tree_nut')});
 it('blocks allergens and unknown information',()=>{
  expect(compatible(dish,{diet:'veg',allergens:['peanuts']})).toBe(false);
  expect(compatible({...dish,allergens:['peanut']},{diet:'veg',allergens:['nuts']})).toBe(false);
  expect(compatible(dish,{diet:'veg',allergens:['sesame']})).toBe(false);
  expect(compatible({...dish,allergens:[],allergensKnown:false},{diet:'veg',allergens:['soy']})).toBe(false);
 });
 it('enforces diet and Jain classification',()=>{
  expect(compatible(dish,{diet:'jain',allergens:[]})).toBe(false);
  expect(compatible({...dish,vegType:'egg'},{diet:'veg',allergens:[]})).toBe(false);
  expect(compatible({...dish,vegType:'egg'},{diet:'eggetarian',allergens:[]})).toBe(true);
  expect(compatible({...dish,vegType:'nonveg'},{diet:'eggetarian',allergens:[]})).toBe(false);
  expect(compatible({...dish,available:false},{diet:'nonveg',allergens:[]})).toBe(false);
 });
 it('calculates travel time and documented fallback',()=>{
  expect(eta(10,{lat:12,lng:77},{lat:null,lng:null})).toBe(30);
  expect(eta(10,{lat:12,lng:77},{lat:12,lng:77})).toBe(10);
  expect(eta(10,{lat:12,lng:77},{lat:12.1,lng:77})).toBe(44);
 });
});