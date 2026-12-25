import {useState,useSyncExternalStore} from 'react';
import {useQuery,useQueryClient,type QueryClient} from '@tanstack/react-query';
import {api,useSession,type Cart} from './lib';
type Operation='increment'|'decrement'|'remove';
const queues=new Map<string,Promise<unknown>>();
const pendingCounts=new Map<string,number>(),listeners=new Set<()=>void>();
const notify=()=>listeners.forEach(fn=>fn());
export function useCartPending(){
 const token=useSession(s=>s.token);
 return useSyncExternalStore(fn=>{listeners.add(fn);return()=>{listeners.delete(fn)}},
  ()=>pendingCounts.get(token)??0,()=>0);
}
let channel:BroadcastChannel|undefined;
export function installCartSync(client:QueryClient){
 if(typeof BroadcastChannel==='undefined')return;
 channel=new BroadcastChannel('twiggy-cart');
 channel.onmessage=()=>{const token=useSession.getState().token;if(token)void client.invalidateQueries({queryKey:['cart',token]})};
}
export function useCartQuery(){
 const token=useSession(s=>s.token);
 return useQuery<Cart>({queryKey:['cart',token],queryFn:({signal})=>api('/api/cart','GET',undefined,signal),
  enabled:!!token,staleTime:0,refetchInterval:5000,refetchOnWindowFocus:true});
}
export function useCartActions(){
 const token=useSession(s=>s.token),client=useQueryClient();
 const [error,setError]=useState(''),[pending,setPending]=useState(0);
 function enqueue(mutate:()=>Promise<Cart>){
  if(!token)return;
  setError('');setPending(n=>n+1);
  pendingCounts.set(token,(pendingCounts.get(token)??0)+1);notify();
  const previous=queues.get(token)??Promise.resolve();
  const work=previous.catch(()=>{}).then(async()=>{
   if(useSession.getState().token!==token)return;
   await client.cancelQueries({queryKey:['cart',token]});
   const cart=await mutate();
   if(useSession.getState().token===token){
    await client.cancelQueries({queryKey:['cart',token]});
    client.setQueryData(['cart',token],cart);channel?.postMessage('updated');
   }
  });
  queues.set(token,work);
  void work.catch(e=>{
   if(useSession.getState().token===token){setError(String(e));void client.invalidateQueries({queryKey:['cart',token]})}
  }).finally(()=>{setPending(n=>n-1);pendingCounts.set(token,Math.max(0,(pendingCounts.get(token)??1)-1));notify();
   if(queues.get(token)===work)queues.delete(token)});
 }
 function adjust(id:string,operation:Operation){
  const requestId=crypto.randomUUID();
  enqueue(()=>api<Cart>('/api/cart/items/'+id+'/adjust','POST',{operation,requestId}));
 }
 function clear(){enqueue(()=>api<Cart>('/api/cart','DELETE'))}
 return {adjust,clear,error,pending};
}
