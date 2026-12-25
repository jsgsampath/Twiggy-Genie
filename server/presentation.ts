import {readFileSync} from 'node:fs';
type Entry={restaurantId:string;originalName:string;displayName:string};
const entries=JSON.parse(readFileSync('data/restaurant-presentation.json','utf8')) as Entry[];
const byId=new Map(entries.map(p=>[p.restaurantId,p]));
export function presentationName(id:string){return byId.get(id)?.displayName??''}
export function resolveRestaurantId(value:string){
 const normalized=value.trim().toLowerCase();
 return entries.find(p=>[p.restaurantId,p.displayName,p.originalName].some(n=>n.toLowerCase()===normalized))?.restaurantId??value;
}
