import {afterAll,describe,expect,it} from 'vitest';
import request from 'supertest';
import {app} from '../server/app.js';
import {db,cities} from '../server/core.js';
afterAll(()=>db.$disconnect());
describe('catalogue city isolation',()=>{
 it('filters all six cities and keeps pages disjoint',async()=>{
  for(const city of cities){
   const seen=new Set<string>();
   for(const open of ['true','false'])for(let page=1;page<=3;page++){
    const r=await request(app).get('/api/public/restaurants').query({city,page,open});
    expect(r.status).toBe(200);
    for(const restaurant of r.body.restaurants){
     expect(restaurant.city).toBe(city);
     expect(seen.has(restaurant.id)).toBe(false);seen.add(restaurant.id);
     expect(restaurant.dishes.every((d:{restaurantId:string})=>d.restaurantId===restaurant.id)).toBe(true);
    }
   }
  }
 });
 it('normalizes Bangalore and rejects invalid cities and cross-city menus',async()=>{
  const r=await request(app).get('/api/public/restaurants').query({city:'Bangalore'});
  expect(r.status).toBe(200);
  expect(r.body.restaurants.every((x:{city:string})=>x.city==='Bengaluru')).toBe(true);
  expect((await request(app).get('/api/public/restaurants').query({city:'Unknown'})).status).toBe(400);
  expect((await request(app).get('/api/public/restaurants/R001').query({city:'Hyderabad'})).status).toBe(404);
 });
 it('synchronizes authenticated city and rejects stale searches',async()=>{
  const user=await request(app).post('/api/eval/token').send({city:'Pune',diet:'nonveg',allergens:[],budget:10000});
  const auth='Bearer '+user.body.token;
  expect((await request(app).get('/api/restaurants').set('Authorization',auth).query({city:'Delhi'})).status).toBe(409);
  const updated=await request(app).patch('/api/profile').set('Authorization',auth).send({city:'Delhi'});
  expect(updated.body.city).toBe('Delhi');
  const results=await request(app).get('/api/restaurants').set('Authorization',auth).query({city:'Delhi'});
  expect(results.body.restaurants.every((r:{city:string})=>r.city==='Delhi')).toBe(true);
 });
 it('keeps cart items when the profile city changes and blocks checkout',async()=>{
  const user=await request(app).post('/api/eval/token').send({city:'Pune',diet:'nonveg',allergens:[],budget:10000});
  const auth='Bearer '+user.body.token;
  const search=await request(app).get('/api/restaurants').set('Authorization',auth).query({city:'Pune'});
  const dish=search.body.restaurants[0].dishes[0];
  expect((await request(app).post('/api/cart/items').set('Authorization',auth).send({dish_id:dish.id,quantity:1})).status).toBe(200);
  await request(app).patch('/api/profile').set('Authorization',auth).send({city:'Delhi'});
  const cart=await request(app).get('/api/cart').set('Authorization',auth);
  expect(cart.body.items[0].dishId).toBe(dish.id);
  expect(cart.body.valid).toBe(false);
  expect((await request(app).post('/api/orders/preview').set('Authorization',auth)).status).toBe(400);
 });
});
