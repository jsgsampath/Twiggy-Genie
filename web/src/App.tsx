import {Button} from './components/button';
import {Curated} from './Curated';
import {MenuPage} from './MenuPage';
import {presentation} from './presentation';
import {openGenie} from './genie-submission';
import React,{useEffect,useState} from 'react';
import {Routes,Route,Link,NavLink,Navigate,useNavigate,useSearchParams,useLocation} from 'react-router-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Sparkles,MapPin,Search,ShoppingBag,UserRound,ChevronDown,ArrowRight,Star,Clock3,Menu as MenuIcon,LogOut,ShieldCheck,Utensils,Code2} from 'lucide-react';
import {api,useSession,cities,type Restaurant,type Cart} from './lib';
import {CatalogImage,ImageCredits} from './CatalogImage';
import {useCartQuery} from './cart-actions';
import {Soup} from 'lucide-react';
import {motion} from 'framer-motion';
function Logo(){return <Link to="/" className="brand"><span className="brand-mark"><Utensils size={23}/><i>✦</i></span><span>Twiggy <b>Genie</b></span></Link>}
function Header(){
 const {token,city,setCity,setToken}=useSession();const nav=useNavigate(),qc=useQueryClient(),loc=useLocation();
 const account=useQuery({queryKey:['profile',token],queryFn:()=>api('/api/profile'),enabled:!!token});
 useEffect(()=>{
  const expired=()=>{void qc.cancelQueries();qc.clear();nav('/login',{replace:true})};
  window.addEventListener('twiggy-session-expired',expired);
  return()=>window.removeEventListener('twiggy-session-expired',expired);
 },[qc,nav]);
 useEffect(()=>{if(account.data?.city)setCity(account.data.city)},[account.data,setCity]);
 const [location,setLocation]=useState(false),[profile,setProfile]=useState(false),[mobile,setMobile]=useState(false),[search,setSearch]=useState(''),[error,setError]=useState('');
 const cart=useCartQuery();
 async function select(c:string){
  c=c.trim().toLowerCase()==='bangalore'?'Bengaluru':cities.find(x=>x.toLowerCase()===c.trim().toLowerCase())??'';
  if(!c){setError('Choose one of the listed cities.');return}
  if(c===city){setLocation(false);return}
  const oldCity=cart.data?.items[0]?.dish.restaurant.city;
  if(oldCity&&oldCity!==c&&!window.confirm('Your cart belongs to '+oldCity+'. Switch city and keep the cart? You can clear it separately.'))return;
  try{
   await qc.cancelQueries({predicate:q=>['home','discover','picks','menu'].includes(String(q.queryKey[0]))});
   if(token){const p=await api('/api/profile','PATCH',{city:c});qc.setQueryData(['profile',token],p)}
   setCity(c);setLocation(false);setError('');void qc.invalidateQueries({queryKey:['cart',token]});
   if(loc.pathname.startsWith('/restaurants/'))nav('/restaurants',{replace:true});
   else if(loc.pathname==='/restaurants'){const q=new URLSearchParams(loc.search);q.delete('page');nav('/restaurants'+(q.size?'?'+q:''),{replace:true})}
  }catch(e){setError(String(e))}
 }
 async function logout(){
  const pending=api('/api/auth/logout','POST').catch(()=>{});
  setToken('');setCity('Bengaluru');void qc.cancelQueries();qc.clear();setProfile(false);nav('/',{replace:true});
  await pending;
 }
 return <header><div className="header-inner"><Logo/><button className="location" aria-label="Select delivery city" onClick={()=>setLocation(!location)}><MapPin size={19}/><span><small>Deliver to</small><strong>{city} <ChevronDown size={14}/></strong></span></button>
 {location&&<div className="popover location-pop"><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void select(String(f.get('city')))}}><input name="city" placeholder="Enter city" list="city-list" aria-label="Enter city"/><datalist id="city-list">{cities.map(c=><option key={c} value={c}/>)}</datalist><button type="submit">Select city</button></form>{cities.map(c=><button key={c} onClick={()=>select(c)}>{c}</button>)}{error&&<small>{error}</small>}</div>}
 <form className="searchbar" onSubmit={e=>{e.preventDefault();nav('/restaurants?q='+encodeURIComponent(search))}}><Search size={19}/><input aria-label="Search food or restaurants" placeholder="Search dishes, restaurants..." value={search} onChange={e=>setSearch(e.target.value)}/></form>
 <nav className={mobile?'nav open':'nav'}>{[['/','Home'],['/restaurants','Restaurants'],['/genie','Genie AI'],['/orders','My Orders']].map(([p,n])=><NavLink key={p} to={p} end={p==='/'} onClick={()=>setMobile(false)}>{n}</NavLink>)}</nav>
 <Link className="cart-link" to="/cart" aria-label="Cart"><ShoppingBag size={21}/><span>{cart.data?.items.reduce((a,i)=>a+i.quantity,0)??0}</span></Link>
 <div className="profile-wrap"><button className="avatar-btn" onClick={()=>token?setProfile(!profile):nav('/login')} aria-label="Account"><UserRound size={20}/></button>{profile&&<div className="popover"><Link to="/profile" onClick={()=>setProfile(false)}>Profile & preferences</Link><button onClick={logout}><LogOut size={16}/> Log out</button></div>}</div>
 <button className="mobile-menu" onClick={()=>setMobile(!mobile)} aria-label="Toggle navigation"><MenuIcon/></button></div></header>
}
const categories=[['South Indian','south-indian'],['Biryani','biryani'],['Chinese','chinese'],['North Indian','north-indian'],['Street Food','street-food'],['Healthy','healthy'],['Desserts','desserts'],['Seafood','seafood']];
function Hero(){
 const nav=useNavigate();const [text,setText]=useState('');const submitted=React.useRef(false);
 useEffect(()=>{submitted.current=false},[]);
 return <section className="hero"><motion.div className="hero-copy" initial={{opacity:0.8}} animate={{opacity:1}} transition={{duration:0.3}}><div className="eyebrow"><Sparkles size={15}/> YOUR AI FOOD ASSISTANT</div><h1>Craving something?<br/>Just ask <em>Genie.</em></h1>
 <p>Tell us what you want to eat. Genie finds the perfect meal, checks your preferences and gets it delivered.</p>
 <form className="ask" onSubmit={e=>{e.preventDefault();if(!text.trim()||submitted.current)return;submitted.current=true;openGenie(nav,text)}}><Sparkles size={21}/><input value={text} onChange={e=>{setText(e.target.value);submitted.current=false}} placeholder="Try “spicy veg lunch under ₹300”" aria-label="Ask Genie"/><Button>Ask Genie <ArrowRight size={17}/></Button></form>
 <div className="hero-note"><ShieldCheck size={16}/> Dietary-aware recommendations <span>•</span> Real-time menus</div></motion.div>
 <div className="hero-photo"><img src="/categories/hero.webp" alt="AI-generated illustrative Indian food spread"/><div className="photo-badge"><span><Sparkles size={18}/></span><div><b>Made for your cravings</b><small>Discover with Genie</small></div></div></div></section>
}
function CategoryStrip(){const nav=useNavigate();return <section className="section"><div className="section-head"><div><div className="kicker">EXPLORE THE MENU</div><h2>What are you craving?</h2></div></div><div className="categories">{categories.map(([name,img])=><button className="category" key={name} onClick={()=>nav('/restaurants?cuisine='+encodeURIComponent(name))}><span>{img?<img loading="lazy" src={'/categories/'+img+'.webp'} alt=""/>:<Soup size={30}/>}</span><b>{name}</b></button>)}</div></section>}
function RestaurantCard({r}:{r:Restaurant}){const p=presentation(r.id);return <Link className="restaurant-card" to={'/restaurants/'+r.id}><div className="card-photo"><CatalogImage kind="restaurant" id={r.id} imagePath={r.imagePath} name={(p?.displayName??r.name)+' · '+r.city}/><span className={r.isOpen?'status':'status closed'}>{r.isOpen?'Open':'Closed'}</span></div><div className="card-info"><div className="card-title"><h3>{p?.displayName??r.name}</h3><span className="rating"><Star size={13} fill="currentColor"/> {r.rating.toFixed(1)}</span></div><p>{p?.displayCuisine??r.cuisine} · {r.city}</p><div className="card-meta"><Clock3 size={15}/> {r.eta} min <span>·</span> Price band {r.priceBand}/4</div></div></Link>}
function Load({error,loading,children}:{error?:unknown;loading?:boolean;children?:React.ReactNode}){return loading?<div className="loading">Loading fresh menus…</div>:error?<div className="error">{String(error)}</div>:<>{children}</>}
function HomePage(){
 const {city,token}=useSession();const q=useQuery<{restaurants:Restaurant[]}>({queryKey:['home',city,token],queryFn:async({signal})=>{const base=(token?'/api/restaurants':'/api/public/restaurants')+'?city='+encodeURIComponent(city);const first=await api<{restaurants:Restaurant[];total:number}>(base,'GET',undefined,signal);const pages=await Promise.all(Array.from({length:Math.max(0,Math.ceil(first.total/12)-1)},(_,i)=>api<{restaurants:Restaurant[]}>(base+'&page='+(i+2),'GET',undefined,signal)));return {restaurants:[...first.restaurants,...pages.flatMap(p=>p.restaurants)]}}});
 const rs=q.data?.restaurants??[];
 return <main className="container"><Hero/><CategoryStrip/><section className="section"><div className="section-head"><div><div className="kicker">CURATED FOR YOU</div><h2>Featured restaurants</h2><p>Popular kitchens near you in {city}</p></div><Link className="text-link" to="/restaurants">View all <ArrowRight size={17}/></Link></div>
 <Load loading={q.isLoading} error={q.error}><div className="restaurant-grid">{rs.slice(0,4).map(r=><RestaurantCard key={r.id} r={r}/>)}</div></Load></section>
 <Curated restaurants={rs}/><section className="how"><Sparkles/><div><h2>How Genie works</h2><p>Ask for a meal, review your matches and confirm your cart. Your dietary preferences stay in the loop.</p></div><Link className="primary" to="/genie">Meet Genie <ArrowRight size={17}/></Link></section></main>
}
function Discovery(){
 const {city,token}=useSession();const [params,setParams]=useSearchParams();const q=params.get('q')??'';const page=Number(params.get('page')??1);
 const filters=new URLSearchParams({city,page:String(page)});if(q)filters.set('query',q);for(const k of ['cuisine','diet','max_price','min_rating','max_eta','spice_level','sort','allergens'])if(params.get(k))filters.set(k,params.get(k)!);
 const query=useQuery<{restaurants:Restaurant[];total:number}>({queryKey:['discover',filters.toString(),token],queryFn:({signal})=>api((token?'/api/restaurants':'/api/public/restaurants')+'?'+filters,'GET',undefined,signal)});
 const change=(key:string,value:string)=>{const n=new URLSearchParams(params);if(value)n.set(key,value);else n.delete(key);n.delete('page');setParams(n)};
 return <main className="container page"><div className="kicker">DISCOVER</div><h1 className="page-title">Restaurants in {city}</h1><p className="sub">Explore menus and find your next favorite meal.</p>
 <div className="filters"><input placeholder="Search dishes or restaurants" value={q} onChange={e=>change('q',e.target.value)}/>
 {([['cuisine','Cuisine',['South Indian','North Indian','Chinese','Biryani','Street Food','Healthy','Desserts','Seafood']],['diet','Diet',['veg','jain','eggetarian','nonveg']],['sort','Sort',['rating','price','eta']]] as [string,string,string[]][]).map(([k,label,opts])=><select key={k} value={params.get(k)??''} onChange={e=>change(k,e.target.value)}><option value="">{label}</option>{opts.map(o=><option key={o}>{o}</option>)}</select>)}
 <input placeholder='Exclude allergens' value={params.get('allergens')??''} onChange={e=>change('allergens',e.target.value)}/> {([['max_price','Max ₹'],['min_rating','Min rating'],['max_eta','Max minutes'],['spice_level','Spice 1–5']]).map(([k,label])=><input key={k} type="number" min="1" placeholder={label} value={params.get(k)??''} onChange={e=>change(k,e.target.value)}/>)}</div>
 <Load loading={query.isLoading} error={query.error}><div className="restaurant-grid">{query.data?.restaurants.map(r=><RestaurantCard key={r.id} r={r}/>)}</div>{!query.data?.total&&<p className="empty">No matching restaurants. Try changing your filters.</p>}
 <div className="pagination"><button disabled={page<=1} onClick={()=>{const n=new URLSearchParams(params);n.set('page',String(page-1));setParams(n)}}>Previous</button><span>Page {page}</span><button disabled={page*12>=(query.data?.total??0)} onClick={()=>{const n=new URLSearchParams(params);n.set('page',String(page+1));setParams(n)}}>Next</button></div></Load></main>
}
function Auth({register=false}:{register?:boolean}){
 const [err,setErr]=useState(''),[busy,setBusy]=useState(false);const {token,setToken,setCity}=useSession();const nav=useNavigate(),qc=useQueryClient(),loc=useLocation();
 async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));setBusy(true);setErr('');try{
  const r=await api('/api/auth/'+(register?'register':'login'),'POST',data);
  qc.clear();setToken(r.token);const p=await api('/api/profile');setCity(p.city);qc.setQueryData(['profile',r.token],p);
  nav(loc.state?.returnTo==='/genie'?'/genie':'/',{replace:true,state:loc.state?.returnTo==='/genie'?{submission:loc.state.submission}:null});
 }catch(e){setToken('');setErr(String(e));setBusy(false)}}
 if(token&&!busy)return <Navigate to="/" replace/>;
 return <main className="narrow page"><div className="panel"><div className="kicker">TWIGGY GENIE</div><h1>{register?'Create an account':'Welcome back'}</h1><p className="sub">{register?'Set up your food preferences next.':'Log in to access your cart and orders.'}</p><form className="form" onSubmit={submit}>{register&&<label>Full name<input name="name" required minLength={2}/></label>}<label>Email<input name="email" type="email" required/></label><label>Password<input name="password" type="password" minLength={8} maxLength={72} required/></label>{err&&<p className="error">{err}</p>}<button className="primary" disabled={busy}>{register?'Sign up':'Log in'} <ArrowRight size={17}/></button></form><p>{register?'Already registered?':'New to Twiggy?'} <Link className="text-link" to={register?'/login':'/signup'} state={loc.state}>{register?'Log in':'Sign up'}</Link></p></div></main>
}
function Profile(){
 const {token,setCity}=useSession();const qc=useQueryClient();const q=useQuery({queryKey:['profile',token],queryFn:()=>api('/api/profile'),enabled:!!token});const [msg,setMsg]=useState('');
 function coordinates(f:FormData,p:any){
  const lat=String(f.get('lat')??''),lng=String(f.get('lng')??'');
  const changed=f.get('city')!==p.city||f.get('address')!==p.address;
  if(!lat||!lng||(changed&&Number(lat)===p.lat&&Number(lng)===p.lng))return {lat:null,lng:null};
  return {lat:Number(lat),lng:Number(lng)};
 }
 function locate(form:HTMLFormElement){
  if(!navigator.geolocation){setMsg('Location is unavailable in this browser.');return}
  navigator.geolocation.getCurrentPosition(pos=>{
   (form.elements.namedItem('lat') as HTMLInputElement).value=String(pos.coords.latitude);
   (form.elements.namedItem('lng') as HTMLInputElement).value=String(pos.coords.longitude);
   setMsg('Location selected. Save preferences to use it for delivery estimates.');
  },()=>setMsg('Location could not be accessed. You can enter coordinates manually.'));
 }
 async function save(e:React.FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);const cart=qc.getQueryData<Cart>(['cart',token]);const cartCity=cart?.items[0]?.dish.restaurant.city;if(cartCity&&cartCity!==f.get('city')&&!window.confirm('Your cart belongs to '+cartCity+'. Change city and keep the cart?'))return;try{const p=await api('/api/profile','PATCH',{city:f.get('city'),diet:f.get('diet'),budget:Number(f.get('budget')),allergens:String(f.get('allergens')).split(',').map(x=>x.trim()).filter(Boolean),address:f.get('address'),...coordinates(f,q.data),cuisines:String(f.get('cuisines')).split(',').map(x=>x.trim()).filter(Boolean),spice:Number(f.get('spice'))});setCity(p.city);qc.invalidateQueries();setMsg('Preferences saved.')}catch(e){setMsg(String(e))}}
 if(!token)return <Gate/>;const p=q.data;
 return <main className="narrow page"><Load loading={q.isLoading} error={q.error}>{p&&<div className="panel"><div className="kicker">YOUR ACCOUNT</div><h1>Food preferences</h1><form className="form" onSubmit={save}><label>City<select name="city" defaultValue={p.city}>{cities.map(c=><option key={c}>{c}</option>)}</select></label><label>Diet<select name="diet" defaultValue={p.diet}>{['veg','jain','eggetarian','nonveg'].map(c=><option key={c}>{c}</option>)}</select></label><label>Allergens, comma separated<input name="allergens" defaultValue={p.allergens.join(', ')}/></label><label>Budget (₹)<input name="budget" type="number" min="1" max="100000" defaultValue={p.budget}/></label><label>Address<input name="address" defaultValue={p.address}/></label><label>Delivery latitude<input name="lat" type="number" min="-90" max="90" step="any" defaultValue={p.lat??''}/></label><label>Delivery longitude<input name="lng" type="number" min="-180" max="180" step="any" defaultValue={p.lng??''}/></label><button type="button" onClick={e=>locate(e.currentTarget.form!)}>Use current location</button><small>Delivery estimates use these coordinates when provided. Otherwise travel time uses a 20-minute estimate.</small><label>Preferred cuisines<input name="cuisines"  defaultValue={p.cuisines.join(', ')}/></label><label>Spice preference<select name="spice" defaultValue={p.spice}>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label><button className="primary">Save preferences</button>{msg&&<p>{msg}</p>}</form></div>}</Load></main>
}
function Gate(){return <main className="narrow page"><div className="panel"><h2>Log in to continue</h2><p>Access your personal cart, preferences and orders.</p><Link className="primary" to="/login">Log in <ArrowRight size={16}/></Link> <Link className="text-link" to="/signup">Sign up</Link></div></main>}
import {CartPage,Checkout,Orders,Tracking,Genie} from './OrderPages';
import {Developers,NotFound} from './Extra';
export default function App(){const {city,token}=useSession();return <><Header/><Routes>
 <Route path="/" element={<HomePage/>}/><Route path="/restaurants" element={<Discovery/>}/><Route path="/restaurants/:id" element={<MenuPage/>}/>
 <Route path="/login" element={<Auth/>}/><Route path="/signup" element={<Auth register/>}/><Route path="/profile" element={<Profile/>}/>
 <Route path="/genie" element={<Genie key={city+':'+token}/>}/><Route path="/cart" element={<CartPage/>}/><Route path="/checkout" element={<Checkout/>}/>
 <Route path="/orders" element={<Orders/>}/><Route path="/orders/:id" element={<Tracking/>}/><Route path="/image-credits" element={<ImageCredits/>}/><Route path="/developers" element={<Developers/>}/><Route path="*" element={<NotFound/>}/>
 </Routes><footer><div className="container footer-inner"><Logo/><span>Food discovery, thoughtfully assisted.</span><Link to="/image-credits">Image credits</Link><Link to="/developers"><Code2 size={16}/> Developers</Link></div></footer></>}
