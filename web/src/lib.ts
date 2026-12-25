import {create} from 'zustand';
export const cities=['Bengaluru','Mumbai','Delhi','Hyderabad','Chennai','Pune'];
type Session={token:string;city:string;setToken:(token:string)=>void;setCity:(city:string)=>void};
export const useSession=create<Session>(set=>({token:localStorage.getItem('twiggy-token')??'',city:localStorage.getItem('twiggy-city')??'Bengaluru',setToken:token=>{if(token)localStorage.setItem('twiggy-token',token);else localStorage.removeItem('twiggy-token');set({token})},setCity:city=>{localStorage.setItem('twiggy-city',city);set({city})}}));
export const money=(p:number)=>'₹'+(p/100).toLocaleString('en-IN',{maximumFractionDigits:2});
export async function request(path:string,options:RequestInit={}){
 const token=useSession.getState().token;
 const r=await fetch((import.meta.env.VITE_API_URL??'')+path,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...options.headers}});
 if(!r.ok){
  if(r.status===401&&token&&useSession.getState().token===token&&!path.startsWith('/api/auth/')){
   useSession.getState().setToken('');useSession.getState().setCity('Bengaluru');
   window.dispatchEvent(new Event('twiggy-session-expired'));
  }
  const e=await r.json().catch(()=>({message:'Request failed'}));throw new Error(e.message??'Request failed')
 }
 return r;
}
export async function api<T=any>(path:string,method='GET',body?:unknown,signal?:AbortSignal):Promise<T>{return (await request(path,{method,signal,body:body===undefined?undefined:JSON.stringify(body)})).json()}
export async function stream(path:string,body:unknown,onEvent:(e:any)=>void,signal:AbortSignal){
 const res=await request(path,{method:'POST',body:JSON.stringify(body),signal});
 await readEvents(res,onEvent);
}
export async function readEvents(res:Response,onEvent:(e:any)=>void){
 const reader=res.body!.getReader(),decoder=new TextDecoder();let buffer='';
 while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let i:number;
 while((i=buffer.indexOf('\n\n'))>=0){const block=buffer.slice(0,i);buffer=buffer.slice(i+2);for(const line of block.split('\n'))if(line.startsWith('data: '))onEvent(JSON.parse(line.slice(6)))}}
}

export type Dish={id:string;name:string;price:number;vegType:string;jainFriendly:boolean;spiceLevel:number;allergens:string[];allergensKnown:boolean;prepMinutes:number;rating:number;eta:number;safe?:boolean;available:boolean};
export type Restaurant={id:string;name:string;city:string;cuisine:string;description:string;rating:number;isOpen:boolean;priceBand:number;eta:number;imagePath?:string|null;dishes:Dish[]};
export type Cart={id:string;version:number;items:{id:string;quantity:number;dishId:string;dish:Dish&{restaurant:Restaurant}}[];subtotal:number;fee:number;total:number;minutes:number;budget:number;valid:boolean};
export type Order={id:string;status:string;total:number;restaurantId:string;restaurant?:{id:string;name:string;city:string}|null;createdAt:string;items:{dishId:string;name:string;quantity:number;price:number}[];history?:{status:string;createdAt:string}[]};
