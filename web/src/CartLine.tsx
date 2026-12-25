import {CatalogImage} from './CatalogImage';
import {CartQuantity} from './CartQuantity';
import {displayName} from './presentation';
import {money,type Cart} from './lib';
export function CartLine({item,compact=false}:{item:Cart['items'][number];compact?:boolean}){
 const d=item.dish;
 return <article className={'cart-line '+(compact?'compact':'')}>
  <CatalogImage id={d.id} name={d.name}/>
  <div className="cart-line-info"><h3>{d.name}</h3>
   <small>{displayName(d.restaurant.id,d.restaurant.name)}</small>
   <small className={'diet '+d.vegType}>{d.vegType}{d.jainFriendly?' · Jain':''}</small>
   <small>{money(d.price)} per item</small>
   <CartQuantity id={d.id} name={d.name} quantity={item.quantity} remove/>
  </div><strong className="cart-line-total">{money(d.price*item.quantity)}</strong>
 </article>;
}
