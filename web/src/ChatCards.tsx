import {Link} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {CatalogImage} from './CatalogImage';
import {displayName} from './presentation';
import {api,money,useSession,type Restaurant,type Order} from './lib';
import {useCartQuery} from './cart-actions';
import {CartQuantity} from './CartQuantity';
export function Recommendations({restaurants,rankedIds}:{restaurants:Restaurant[];rankedIds?:string[]}){
 const {token}=useSession();
 const cart=useCartQuery();
 const picks=restaurants.flatMap(r=>r.dishes.map(d=>({r,d})));
 if(rankedIds)picks.sort((a,b)=>rankedIds.indexOf(a.d.id)-rankedIds.indexOf(b.d.id));
 return <div className="chat-food-cards">{picks.slice(0,12).map(({r,d})=>{
  const qty=cart.data?.items.find(i=>i.dishId===d.id)?.quantity??0;
  return <article key={d.id} className="chat-food-card"><CatalogImage id={d.id} name={d.name}/><div>
   <b>{d.name}</b><Link to={'/restaurants/'+r.id}>{displayName(r.id,r.name)}</Link>
   <small>{money(d.price)} · ★ {d.rating} · {d.eta} min</small>
   <small>{d.vegType}{d.jainFriendly?' · Jain-friendly':''} · Spice {d.spiceLevel}/5 · {d.allergens.length?'Listed allergens: '+d.allergens.join(', '):'Allergen information incomplete'}</small>
   {token&&<CartQuantity id={d.id} name={d.name} quantity={qty} canAdd={d.safe!==false&&r.isOpen} remove/>}
  </div></article>
 })}</div>;
}
export function ChatTracking({id}:{id:string}){
 const q=useQuery<Order>({queryKey:['chat-order',id],queryFn:()=>api('/api/orders/'+id),refetchInterval:3000});
 return <Link className="outline" to={'/orders/'+id}>{q.data?.status.replaceAll('_',' ')??'Track order'} · View tracking</Link>;
}
