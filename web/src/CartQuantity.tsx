import {Minus,Plus,Trash2} from 'lucide-react';
import {useCartActions} from './cart-actions';
import {useSession} from './lib';
import {useNavigate} from 'react-router-dom';
export function CartQuantity({id,name,quantity,canAdd=true,remove=false}:{id:string;name:string;quantity:number;canAdd?:boolean;remove?:boolean}){
 const {adjust,error,pending}=useCartActions();
 const token=useSession(s=>s.token),navigate=useNavigate();
 return <div className="cart-quantity-control" aria-busy={pending>0}>
  {quantity===0?<button className="outline" disabled={!canAdd} onClick={()=>token?adjust(id,'increment'):navigate('/login')}><Plus size={15}/> Add</button>:
   <><div className="quantity">
    <button aria-label={'Decrease '+name+' quantity'} onClick={()=>adjust(id,'decrement')}><Minus size={15}/></button>
    <span aria-live="polite">{quantity}</span>
    <button aria-label={'Increase '+name+' quantity'} disabled={!canAdd||quantity>=20} onClick={()=>adjust(id,'increment')}><Plus size={15}/></button>
   </div>
   {remove&&<button className="icon-btn" aria-label={'Remove '+name} onClick={()=>adjust(id,'remove')}><Trash2 size={16}/></button>}</>}
  {error&&<small role="alert" className="error">{error}</small>}
 </div>;
}
