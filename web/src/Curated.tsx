import {Link} from 'react-router-dom';
import {CatalogImage,imageEntry} from './CatalogImage';
import {money,type Restaurant} from './lib';

export function Curated({restaurants}:{restaurants:Restaurant[]}){
 const all=restaurants.flatMap(r=>r.dishes.map(d=>({...d,r})));
 const used=new Set<string>();
 const groups=[
  {title:'Recommended dishes',params:'sort=eta',eligible:()=>true},
  {title:'Quick delivery',params:'sort=eta',eligible:()=>true},
  {title:'Budget-friendly meals',params:'max_price=250&sort=price',eligible:(d:typeof all[number])=>d.price<=25000},
  {title:'Vegetarian picks',params:'diet=veg',eligible:(d:typeof all[number])=>d.vegType==='veg'},
  {title:'Jain-friendly picks',params:'diet=jain',eligible:(d:typeof all[number])=>d.vegType==='veg'&&d.jainFriendly}
 ];
 const selections=new Map<string,typeof all>();
 // Reserve the smaller dietary groups first so other sections cannot consume their images.
 for(const index of [4,3,2,1,0]){
  const g=groups[index];
  const candidates=all.filter(d=>!used.has(d.id)&&g.eligible(d));
  candidates.sort((a,b)=>Number(!!imageEntry('dish',b.id))-Number(!!imageEntry('dish',a.id))||b.rating-a.rating||a.eta-b.eta||a.id.localeCompare(b.id));
  const names=new Set<string>();const picks= candidates.filter(d=>{if(names.has(d.name))return false;names.add(d.name);return true}).slice(0,4);
  picks.forEach(d=>used.add(d.id));
  selections.set(g.title,picks);
 }
 return <>{groups.map(g=>{
  const picks=selections.get(g.title)??[];
  return <section className="section" key={g.title}><div className="section-head"><div><div className="kicker">EXPLORE MORE</div><h2>{g.title}</h2></div><Link className="text-link" to={'/restaurants?'+g.params}>View all →</Link></div>
   <div className="dish-strip">{picks.map(d=><Link className="mini-dish" key={d.id} to={'/restaurants/'+d.r.id}><CatalogImage id={d.id} name={d.name}/><div><b>{d.name}</b><p>{money(d.price)} · {d.eta} min</p></div></Link>)}</div>
   {!picks.length&&<p>No matching dishes available.</p>}</section>;
 })}</>;
}
