import data from './restaurant-presentation.json';
const entries=new Map(data.map(p=>[p.restaurantId,p]));
export const presentation=(id:string)=>entries.get(id);
export const displayName=(id:string,fallback:string)=>entries.get(id)?.displayName??fallback;
