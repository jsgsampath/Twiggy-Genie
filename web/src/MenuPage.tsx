import {useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {ArrowRight,Clock3,Search,Star} from 'lucide-react';
import {api,money,useSession,type Restaurant} from './lib';
import {CatalogImage} from './CatalogImage';
import {CartQuantity} from './CartQuantity';
import {useCartQuery} from './cart-actions';
import {presentation} from './presentation';
import {MenuScroller} from './MenuScroller';
import './menu-layout.css';

export function MenuPage(){
 const {id}=useParams(),{token,city}=useSession();
 const [query,setQuery]=useState(''),[diet,setDiet]=useState('all');
 const cart=useCartQuery();
 const menu=useQuery<Restaurant>({queryKey:['menu',id,city,token],queryFn:({signal})=>api((token?'/api/restaurants/':'/api/public/restaurants/')+id+'?city='+encodeURIComponent(city),'GET',undefined,signal)});
 const r=menu.data,p=id?presentation(id):undefined;
 if(menu.isLoading)return <main className="container page">Loading menu…</main>;
 if(menu.error||!r)return <main className="container page"><p className="error">{String(menu.error??'Restaurant unavailable')}</p><Link to="/restaurants">Browse restaurants</Link></main>;
 const visible=r.dishes.filter(d=>d.name.toLowerCase().includes(query.toLowerCase())&&(diet==='all'||(diet==='veg'?d.vegType==='veg':d.vegType!=='veg')));
 const groups=(p?.menuCategories??[{name:'Menu',dishIds:r.dishes.map(d=>d.id)}]).map(g=>({name:g.name,dishes:visible.filter(d=>g.dishIds.includes(d.id))})).filter(g=>g.dishes.length);
 const recommendations=[...visible].sort((a,b)=>b.rating-a.rating).filter((d,i,a)=>a.findIndex(x=>x.name.replace(/ \((Regular|Large|Special|Combo)\)$/,'')===d.name.replace(/ \((Regular|Large|Special|Combo)\)$/,''))===i).slice(0,3);
 const count=cart.data?.items.reduce((n,i)=>n+i.quantity,0)??0;
 return <main className="container page restaurant-detail">
  <Link className="text-link" to="/restaurants">← All restaurants</Link>
  <section className="detail-hero"><CatalogImage kind="restaurant" id={r.id} name={p?.displayName??r.name}/>
   <div className="detail-heading"><div className="kicker">{p?.displayCuisine??r.cuisine} · {r.city}</div><h1>{p?.displayName??r.name}</h1>
    <div className="detail-stats"><span><Star size={15} fill="currentColor"/> {r.rating.toFixed(1)}</span><span><Clock3 size={15}/> {r.eta} min delivery</span><span className={r.isOpen?'status':'status closed'}>{r.isOpen?'Open now':'Closed'}</span></div>
    <p>{p?.displayDescription??r.description}</p><small>Illustrative food image</small>
    <details className="mobile-restaurant-info"><summary>Restaurant details</summary><p>{p?.displayDescription??r.description}</p><small>Illustrative food image</small></details>
   </div>
  </section>
  <h2 className="menu-title">Menu</h2>
  <div className="menu-tools"><label className="menu-search"><Search size={18}/><input placeholder="Search this menu" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <div className="diet-filters">{[['all','All'],['veg','Vegetarian'],['nonveg','Non-vegetarian']].map(([v,label])=><button key={v} className={diet===v?'selected':''} onClick={()=>setDiet(v)}>{label}</button>)}</div></div>
  <div className="menu-workspace">
   <MenuScroller recommendations={recommendations} sections={groups.map(g=>({
    id:'category-'+g.name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),label:g.name,
    content:<div className="menu-list">{g.dishes.map(d=>{
    const qty=cart.data?.items.find(i=>i.dishId===d.id)?.quantity??0;
    return <article className="menu-item" id={'dish-'+d.id} key={d.id}><div><span className={'diet '+d.vegType}>{d.vegType}</span> {d.jainFriendly&&<span className="diet veg">Jain</span>}<h3>{d.name}</h3><b>{money(d.price)}</b>
     <p>Spice {d.spiceLevel}/5 · {d.prepMinutes} min preparation</p><p>Allergens: {d.allergens.length?d.allergens.join(', '):'none listed'}</p></div>
     <CatalogImage id={d.id} name={d.name}/>
     <CartQuantity id={d.id} name={d.name} quantity={qty} canAdd={r.isOpen&&d.safe!==false} remove/>
    </article>
   })}</div>
   }))}/>
   <aside className="panel menu-cart"><h2>Your cart</h2><p>{count} items</p><b>{money(cart.data?.total??0)}</b><Link className="primary" to="/cart">View cart <ArrowRight size={16}/></Link></aside>
  </div>
  {count>0&&<Link className="mobile-menu-cart" to="/cart"><span>{count} items · {money(cart.data?.total??0)}</span><b>View cart <ArrowRight size={16}/></b></Link>}
 </main>
}
