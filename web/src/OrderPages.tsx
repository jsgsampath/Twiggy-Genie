import {displayName} from './presentation';
import {CatalogImage} from './CatalogImage';
import {Recommendations,ChatTracking} from './ChatCards';
import {ChatText} from './ChatText';
import {CartLine} from './CartLine';
import {useCartQuery,useCartActions,useCartPending} from './cart-actions';
import React,{useEffect,useRef,useState} from 'react';
import {Link,useNavigate,useParams,useLocation} from 'react-router-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Sparkles,ArrowRight,Plus,Send,Mic,Square,CheckCircle2,History,ShoppingBag,RefreshCw} from 'lucide-react';
import {api,request,stream,readEvents,useSession,money,type Cart,type Order} from './lib';
import {consumeSubmission,createSubmission,wasConsumed,type GenieSubmission} from './genie-submission';
import './genie-input.css';
function Gate(){return <main className="narrow page"><div className="panel"><h2>Log in to continue</h2><Link className="primary" to="/login">Log in</Link> <Link to="/signup">Sign up</Link></div></main>}
export function CartPage(){
 const {token,city}=useSession();
 const q=useCartQuery(),actions=useCartActions();
 if(!token)return <Gate/>;const c=q.data;
 return <main className="container page"><div className="kicker">YOUR BASKET</div><h1 className="page-title">Shopping cart</h1>{q.error&&<p className="error">{String(q.error)}</p>}
 {c?.items[0]&&c.items[0].dish.restaurant.city!==city&&<p className="notice">Your cart belongs to {c.items[0].dish.restaurant.city}. Clear it explicitly to order in {city}.</p>}
 {c&&(!c.items.length?<div className="panel empty"><ShoppingBag/><h2>Your cart is empty.</h2><Link className="primary" to="/restaurants">Browse food</Link></div>:<div className="checkout-grid"><div className="panel">{c.items.map(i=><CartLine key={i.id} item={i}/>)}</div>
 <div className="panel summary"><h2>Bill summary</h2><button className="subtle" onClick={()=>{if(window.confirm('Clear all items from your cart?'))actions.clear()}}>Clear cart</button>{actions.error&&<p className="error">{actions.error}</p>}<Totals c={c}/>{!c.valid&&<p className="error">Cart no longer meets your preferences or budget.</p>}<Link className={'primary '+(!c.valid?'disabled':'')} to={c.valid?'/checkout':'/cart'}>Review order <ArrowRight size={17}/></Link></div></div>)}</main>
}
function Totals({c}:{c:Cart}){return <div className="totals"><div><span>Subtotal</span><b>{money(c.subtotal)}</b></div><div><span>Delivery fee</span><b>{money(c.fee)}</b></div><div className="total"><span>Total</span><b>{money(c.total)}</b></div><p>Estimated delivery · {c.minutes} min</p></div>}
type Preview={confirmation_id:string;expires_at:string;cart:Cart;additional_confirmation_required:boolean};
export function Checkout(){
 const {token}=useSession();const [p,setP]=useState<Preview>(),[err,setErr]=useState(''),[extra,setExtra]=useState(false),[busy,setBusy]=useState(false);const nav=useNavigate(),qc=useQueryClient();
 const cart=useCartQuery(),generation=useRef(0),pending=useCartPending();
 async function refresh(){const n=++generation.current;setP(undefined);setErr('');setExtra(false);
  try{const preview=await api<Preview>('/api/orders/preview','POST');if(n===generation.current)setP(preview)}
  catch(e){if(n===generation.current)setErr(String(e))}}
 useEffect(()=>{
  if(token&&cart.data?.items.length)void refresh();
  else {generation.current++;setP(undefined);setExtra(false)}
  return()=>{generation.current++};
 },[token,cart.data?.version]);
 async function place(){if(!p)return;setBusy(true);try{if(p.additional_confirmation_required && extra)await api('/api/orders/confirm-high-value','POST',{confirmation_id:p.confirmation_id});const o=await api('/api/orders/place','POST',{confirmation_id:p.confirmation_id});await qc.invalidateQueries({queryKey:['cart']});nav('/orders/'+o.id,{state:{placed:true}})}catch(e){setErr(String(e))}finally{setBusy(false)}}
 if(!token)return <Gate/>;
 return <main className="narrow page"><div className="panel"><div className="kicker">CHECKOUT</div><h1>Review your order</h1><p className="sub">Check the details before confirming this simulated order.</p>{err&&<p className="error">{err}</p>}
 {cart.data?.items.map(i=><CartLine key={i.id} item={i}/>)}
 {cart.data&&!cart.data.items.length&&<><p>Your cart is empty.</p><Link className="primary" to="/restaurants">Browse food</Link></>}
 {p&&<><Totals c={p.cart}/>{p.additional_confirmation_required&&<label className="check"><input type="checkbox" checked={extra} onChange={e=>setExtra(e.target.checked)}/> I additionally approve this order above ₹2,000.</label>}
 <button className="primary" disabled={busy||pending>0||p.cart.version!==cart.data?.version||(p.additional_confirmation_required&&!extra)} onClick={place}>Confirm and place order <CheckCircle2 size={17}/></button></>}
 <button className="subtle" onClick={refresh}><RefreshCw size={15}/> Refresh preview</button></div></main>
}
export function Orders(){
 const {token}=useSession();const q=useQuery<Order[]>({queryKey:['orders',token],queryFn:()=>api('/api/orders'),enabled:!!token});
 if(!token)return <Gate/>;return <main className="container page"><div className="kicker">ORDER HISTORY</div><h1 className="page-title">My orders</h1>{q.error&&<p className="error">{String(q.error)}</p>}{q.data?.length===0&&<p>No orders yet. <Link to="/restaurants">Explore restaurants</Link></p>}
 <div className="order-list">{q.data?.map(o=><Link className="panel order-card" key={o.id} to={'/orders/'+o.id}><CatalogImage kind="restaurant" id={o.restaurantId} name={displayName(o.restaurantId,o.restaurant?.name??o.restaurantId)}/><div><span className="status">{o.status.replaceAll('_',' ')}</span><h3>{displayName(o.restaurantId,o.restaurant?.name??o.restaurantId)}</h3><p>{o.items.map(i=>i.name).join(', ')}</p><div className="order-thumbs">{o.items.slice(0,3).map(i=><CatalogImage key={i.dishId} id={i.dishId} name={i.name}/>)}</div><p>{new Date(o.createdAt).toLocaleString()} · {money(o.total)}</p></div><ArrowRight/></Link>)}</div></main>
}
export function Tracking(){
 const {id}=useParams();const {token}=useSession();const [o,setO]=useState<Order>(),[err,setErr]=useState('');const loc=useLocation();
 const nav=useNavigate(),qc=useQueryClient(),pending=useCartPending(),reorderKey=useRef('');
 useEffect(()=>{if(!token||!id)return;const ac=new AbortController();void(async()=>{try{const res=await request('/api/orders/'+id+'/events',{signal:ac.signal});await readEvents(res,setO)}catch(e){if(!ac.signal.aborted)setErr(String(e))}})();return()=>ac.abort()},[token,id]);
 async function cancel(){try{const v=await api('/api/orders/'+id+'/cancel','POST');setO(v)}catch(e){setErr(String(e))}}
 async function reorder(){
  if(!id)return;
  reorderKey.current||=crypto.randomUUID();
  try{
   const cart=await api<Cart>('/api/orders/'+id+'/reorder','POST',{requestId:reorderKey.current});
   qc.setQueryData(['cart',token],cart);reorderKey.current='';nav('/cart');
  }catch(e){setErr(String(e))}
 }
 if(!token)return <Gate/>;const states=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'];
 return <main className="narrow page"><div className="panel"><div className="kicker">SIMULATED DELIVERY</div><h1>{loc.state?.placed?'Order confirmed':'Live order tracking'}</h1>{err&&<p className="error">{err}</p>}{o&&<><CatalogImage kind="restaurant" id={o.restaurantId} name={displayName(o.restaurantId,o.restaurant?.name??o.restaurantId)} className="tracking-cover"/><p>Order {o.id}</p><p>{displayName(o.restaurantId,o.restaurant?.name??o.restaurantId)} · {o.restaurant?.city}</p><span className="status">{o.status.replaceAll('_',' ')}</span><div className="timeline">{states.map((s,i)=><div key={s} className={o.history?.some(h=>h.status===s)?'done':''}><i>{i+1}</i>{s.replaceAll('_',' ')}</div>)}</div><Totals c={{subtotal:o.total,fee:0,total:o.total,minutes:0} as Cart}/>{o.items.map(i=><div className="line-item" key={i.dishId}><CatalogImage id={i.dishId} name={i.name}/>{i.quantity} × {i.name}<b>{money(i.price*i.quantity)}</b></div>)}{['PLACED','ACCEPTED'].includes(o.status)&&<button className="outline" onClick={cancel}>Cancel order</button>}<button className="primary" disabled={pending>0} onClick={()=>void reorder()}>Reorder items</button></>}</div></main>
}
function ChatOrderPreview({preview}:{preview:Preview}){
 const qc=useQueryClient();const [error,setError]=useState(''),[busy,setBusy]=useState(false),[extra,setExtra]=useState(false);
 const cart=useCartQuery(),pending=useCartPending(),stale=cart.data?.version!==preview.cart.version;
 const [orderId,setOrderId]=useState(''),[cancelled,setCancelled]=useState(false);
 async function confirm(){
  setBusy(true);setError('');
  try{
   if(preview.additional_confirmation_required&&extra)await api('/api/orders/confirm-high-value','POST',{confirmation_id:preview.confirmation_id});
   const order=await api<Order>('/api/orders/place','POST',{confirmation_id:preview.confirmation_id});
   setOrderId(order.id);await qc.invalidateQueries({queryKey:['cart']});void qc.invalidateQueries({queryKey:['orders']});
  }catch(e){setError(String(e))}finally{setBusy(false)}
 }
 async function cancel(){
  setBusy(true);try{await api('/api/orders/cancel-preview','POST',{confirmation_id:preview.confirmation_id});setCancelled(true)}
  catch(e){setError(String(e))}finally{setBusy(false)}
 }
 if(orderId)return <ChatTracking id={orderId}/>;
 if(cancelled)return <p>Checkout cancelled. Your items remain in the cart.</p>;
 const c=preview.cart;
 return <section className="chat-order-preview panel"><h3>Order summary</h3>
 {c.items.map(i=><CartLine key={i.id} item={i} compact/>)}
 <Totals c={c}/>
 {stale&&<p className="notice">Your cart changed. <Link to="/checkout">Review the updated order</Link>.</p>}
 {preview.additional_confirmation_required&&<label className="check"><input type="checkbox" checked={extra} onChange={e=>setExtra(e.target.checked)}/> I additionally approve this order above ₹2,000.</label>}
 {error&&<p className="error">{error}</p>}
 <div className="preview-actions"><button className="primary" disabled={busy||pending>0||stale||preview.additional_confirmation_required&&!extra} onClick={()=>void confirm()}>Confirm Order</button>
 <Link className="outline" to="/cart">Modify Order</Link><button className="subtle" disabled={busy} onClick={()=>void cancel()}>Cancel Checkout</button></div>
 </section>
}
function ChatCartContents(){
 const cart=useCartQuery();
 return cart.data?.items.length?<div>{cart.data.items.map(i=><CartLine key={i.id} item={i} compact/>)}</div>:<p>Your cart is empty.</p>;
}
type Msg={role:'user'|'assistant';content:string;status?:string;tools?:{name:string;error:boolean;result:any}[];preview?:boolean;orderPreview?:Preview;cart?:boolean;restaurants?:any[];rankedIds?:string[];orderId?:string};
export function Genie(){
 const {token,setCity}=useSession();const loc=useLocation(),nav=useNavigate();const qc=useQueryClient();
 const [messages,setMessages]=useState<Msg[]>([]),[text,setText]=useState(''),[id,setId]=useState<string>(),[busy,setBusy]=useState(false),[err,setErr]=useState(''),[history,setHistory]=useState(false),[cartOpen,setCartOpen]=useState(false);
 const abort=useRef<AbortController|null>(null),end=useRef<HTMLDivElement>(null);
 const sending=useRef(false);
 const retry=useRef<{text:string;id:string}|null>(null);
 const cart=useCartQuery();
 const hist=useQuery<any[]>({queryKey:['conversations',token],queryFn:()=>api('/api/conversations'),enabled:!!token&&history});
 useEffect(()=>{end.current?.scrollIntoView({block:'nearest'})},[messages]);
 useEffect(()=>()=>abort.current?.abort(),[]);
 function patch(fn:(m:Msg)=>Msg){setMessages(old=>{const a=[...old];if(a.length)a[a.length-1]=fn(a[a.length-1]);return a})}
 async function send(value=text,submission?:GenieSubmission, isRetry=false){const next=submission??createSubmission(value);if(!next||!token||sending.current)return;sending.current=true;value=next.text;setText('');setErr('');setBusy(true);
 if(!isRetry)setMessages(m=>[...m,{role:'user',content:value},{role:'assistant',content:'',tools:[]}]);
 else setMessages(m=>{const a=[...m];if(a.at(-1)?.role==='assistant')a[a.length-1]={role:'assistant',content:'',tools:[]};return a});
 const ac=new AbortController();abort.current=ac;
 const requestId=isRetry&&retry.current?.text===value?retry.current.id:next.id;retry.current={text:value,id:requestId};
 try{await stream('/api/chat',{text:value,conversationId:id,requestId},e=>{
  if(e.type==='conversation')setId(e.id);
  if(e.type==='city'){
   qc.setQueryData(['profile',token],(p:any)=>p?{...p,city:e.city}:p);setCity(e.city);
   void qc.invalidateQueries({queryKey:['cart',token]});
  }
  if(e.type==='status')patch(m=>({...m,status:e.message}));
  if(e.type==='recommendations')patch(m=>({...m,restaurants:e.restaurants,rankedIds:e.rankedIds}));
  if(e.type==='order')patch(m=>({...m,orderId:e.id}));
  if(e.type==='cart')patch(m=>({...m,cart:true}));
  if(e.type==='checkout')patch(m=>({...m,preview:true}));
  if(e.type==='order_preview')patch(m=>({...m,orderPreview:e.preview,preview:false}));
  if(e.type==='done')retry.current=null;
  if(e.type==='text')patch(m=>({...m,content:m.content+e.text,status:undefined}));
  if(e.type==='tool'){patch(m=>({...m,tools:[...(m.tools??[]),{name:e.name,error:e.isError,result:e.result}],restaurants:e.name==='search_restaurants'&&!e.isError?e.result?.restaurants:m.restaurants,orderId:e.name==='track_order'&&!e.isError?e.result?.id:m.orderId}));void qc.invalidateQueries({queryKey:['cart']})}
  if(e.type==='error'||e.type==='notice')setErr(e.message);
 },ac.signal)}catch(e){if(!ac.signal.aborted)setErr(String(e))}finally{sending.current=false;setBusy(false);void qc.invalidateQueries({queryKey:['conversations']})}}
 useEffect(()=>{
  const submission=loc.state?.submission as GenieSubmission|undefined;
  if(!token||!submission?.text||!submission.id)return;
  let cancelled=false;
  // Strict Mode replays effects. Accept only after the replay has settled.
  queueMicrotask(()=>{
   if(cancelled)return;
   if(!wasConsumed(submission.id)){
    consumeSubmission(submission.id);void send(submission.text,submission);
   }
   nav('/genie',{replace:true,state:null});
  });
  return()=>{cancelled=true};
 // A navigation entry identifies a single submission.
 },[loc.key,token]);
 function voice(){const w=window as any;const Speech=w.SpeechRecognition??w.webkitSpeechRecognition;if(!Speech){setErr('Voice input is unavailable in this browser. Please type your request.');return}const rec=new Speech();rec.lang='en-IN';rec.onresult=(e:any)=>void send([text,e.results[0][0].transcript].filter(Boolean).join(' '));rec.onerror=()=>setErr('Microphone unavailable or permission denied.');rec.start()}
 function fresh(){abort.current?.abort();setId(undefined);setMessages([]);setErr('');setHistory(false)}
 if(!token)return <main className="narrow page"><div className="panel"><h2>Log in to continue</h2><Link className="primary" to="/login" state={{returnTo:'/genie',submission:loc.state?.submission}}>Log in</Link> <Link to="/signup" state={{returnTo:'/genie',submission:loc.state?.submission}}>Sign up</Link></div></main>;
 return <main className="container page"><div className="kicker">YOUR AI ASSISTANT</div><h1 className="page-title">Genie chat</h1>
 <div className="chat-layout"><aside className="chat-side panel"><button className="primary" onClick={fresh}><Plus size={16}/> New chat</button><button className="subtle" onClick={()=>setHistory(!history)}><History size={16}/> Chat history</button>{history&&hist.data?.map(h=><button className="history-item" key={h.id} onClick={()=>{if(busy)return;setId(h.id);setMessages(h.messages.map((m:any)=>({role:m.role,content:m.content})));setHistory(false)}}>{h.messages[0]?.content?.slice(0,38)??'Conversation'}</button>)}
 <h4>Try asking</h4>{['Find spicy vegetarian food under ₹300.','Order something Jain-friendly.','Suggest a healthy high-protein meal.','Find dinner without peanuts.','Order my usual meal.','Mujhe ₹200 ke andar kuch spicy chahiye.'].map(s=><button className="prompt" key={s} disabled={busy} onClick={()=>void send(s)}>{s}</button>)}</aside>
 <section className="chat-main panel"><div className="chat-heading"><span className="genie-avatar"><Sparkles/></span><div><b>Genie</b><small>Food ordering assistant</small></div><button className="mobile-cart" aria-label="Live cart" onClick={()=>setCartOpen(!cartOpen)}><ShoppingBag size={18}/></button></div>
 <div className="messages">{!messages.length&&<div className="welcome"><Sparkles size={32}/><h2>What are you hungry for?</h2><p>Ask me to find a meal that fits your preferences.</p></div>}
 {messages.map((m,i)=><div className={'bubble '+m.role} key={i}><small>{m.role==='user'?'You':'Genie'}</small><div>{m.content?(m.role==='assistant'?<ChatText text={m.content}/>:m.content):(busy&&i===messages.length-1?(m.status??'Thinking…'):'')}</div>{m.tools?.map((t,j)=><details key={j}><summary>{t.error?'Failed':'Operation details'} · {t.name}</summary><pre>{JSON.stringify(t.result,null,2)?.slice(0,4000)}</pre></details>)}{m.restaurants?.length? <Recommendations restaurants={m.restaurants} rankedIds={m.rankedIds}/>:null}{m.cart&&<ChatCartContents/>}{m.orderPreview&&<ChatOrderPreview preview={m.orderPreview}/>}{m.orderId&&<ChatTracking id={m.orderId}/>}{m.preview&&<Link className="primary" to="/checkout">Review and confirm <ArrowRight size={15}/></Link>}</div>)}<div ref={end}/></div>
 {err&&<p className="error">{err} {retry.current&&<button disabled={busy} onClick={()=>void send(retry.current!.text,undefined,true)}>Retry</button>}</p>}<form className="chat-input" onSubmit={e=>{e.preventDefault();void send()}}><textarea rows={1} value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send()}}} placeholder="Ask Genie anything about food…"/><button type="button" className="icon-btn" disabled={busy} onClick={voice} aria-label="Voice input"><Mic size={19}/></button>{busy?<button type="button" className="primary" onClick={()=>abort.current?.abort()}><Square size={17}/> Stop</button>:<button className="primary" aria-label="Send"><Send size={17}/></button>}</form></section>
 <aside className={'chat-cart panel '+(cartOpen?'visible':'')}><h3><ShoppingBag size={19}/> Live cart <small>{cart.data?.items.reduce((n,i)=>n+i.quantity,0)??0} items</small></h3>
 {cart.data?.items.length?<div className="live-cart-items">{cart.data.items.map(i=><CartLine key={i.id} item={i} compact/>)}</div>:<p>Your cart is empty.</p>}
 {cart.data&&<Totals c={cart.data}/>}<Link className="outline" to="/cart">View cart</Link>
 {!!cart.data?.items.length&&<Link className="primary" to="/checkout">Checkout</Link>}</aside></div></main>
}
