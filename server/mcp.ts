import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import * as commerce from './core.js';
import {foodStateSchema} from './food-intent.js';
import {searchFood} from './food-service.js';
import {resolveOrderFood,inspectOrderRecovery} from './order-resolution.js';
const dish=z.object({id:z.string(),name:z.string(),price:z.number().int(),vegType:z.string(),jainFriendly:z.boolean(),allergens:z.array(z.string()),spiceLevel:z.number().int(),prepMinutes:z.number().int()}).passthrough();
const restaurant=z.object({id:z.string(),name:z.string(),city:z.string(),cuisine:z.string(),rating:z.number(),isOpen:z.boolean(),dishes:z.array(dish)}).passthrough();
const cart=z.object({id:z.string(),items:z.array(z.object({dishId:z.string(),quantity:z.number().int(),dish}).passthrough()),subtotal:z.number().int(),fee:z.number().int(),total:z.number().int(),minutes:z.number().int(),valid:z.boolean()}).passthrough();
const order=z.object({id:z.string(),status:z.string(),total:z.number().int()}).passthrough();
const outputs:Record<string,z.ZodType>={search_restaurants:z.object({restaurants:z.array(restaurant),total:z.number().int(),page:z.number().int()}),get_menu:restaurant,add_to_cart:cart,view_cart:cart,update_cart:cart,clear_cart:cart,preview_order:z.object({confirmation_id:z.string(),expires_at:z.string(),cart,additional_confirmation_required:z.boolean()}),place_order:order,track_order:order,cancel_order:order,confirm_high_value:z.object({approved:z.boolean()}),get_user_profile:z.object({userId:z.string(),diet:z.string(),allergens:z.array(z.string()),budget:z.number()} ).passthrough(),get_order_history:z.array(order)};
export function createTools(userId:string,budgetLimit?:number,cityScoped=false,conversationId?:string){
 const m=new McpServer({name:'twiggy-commerce',version:'1.0.0'});
 function tool(name:string,description:string,shape:Record<string,z.ZodTypeAny>,fn:(a:any)=>Promise<unknown>){
  m.registerTool(name,{description,inputSchema:shape,outputSchema:{data:outputs[name]??z.unknown()}},async args=>{
   try{const result=await fn(args);return {content:[{type:'text' as const,text:JSON.stringify(result)}],structuredContent:{data:JSON.parse(JSON.stringify(result))}}}
   catch(e){return {isError:true,content:[{type:'text' as const,text:JSON.stringify({error:e instanceof commerce.Fault?e.code:'INTERNAL',message:e instanceof commerce.Fault?e.message:'Tool failed'})}]}}
  });
 }
 tool('search_food','Strictly search verified dishes using validated food categories, exclusions and filters. Prices are in rupees.',{state:foodStateSchema},a=>searchFood(userId,a.state));
 tool('resolve_order_food','Resolve requested dish names to eligible catalogue IDs without substituting dishes.',{
  items:z.array(z.object({dishName:z.string().min(1).max(100),quantity:z.number().int().min(1).max(20)})).min(1).max(10),
  state:foodStateSchema,selection:z.enum(['default','price','rating']),restaurant:z.string().max(150).optional()
 },async a=>{
  try{return {matched:true,items:await resolveOrderFood(userId,a.items,a.state,a.selection,a.restaurant)}}
  catch(e){
   if(e instanceof commerce.Fault&&['UNAVAILABLE','BUDGET'].includes(e.code))return {matched:false,code:e.code};
   throw e;
  }
 });
 tool('inspect_order_recovery','Inspect candidate counts and safe alternatives without changing the cart.',{
  items:z.array(z.object({dishName:z.string().min(1).max(100),quantity:z.number().int().min(1).max(20)})).min(1).max(10),
  state:foodStateSchema,selection:z.enum(['default','price','rating']).optional(),restaurant:z.string().max(150).optional()
 },a=>inspectOrderRecovery(userId,a.items,a.state,a.selection,a.restaurant));
 tool('add_genie_items','Atomically add resolved dishes with a retry receipt.',{
  items:z.array(z.object({dishId:z.string(),quantity:z.number().int().min(1).max(20)})).min(1).max(10),
  request_id:z.string().min(1).max(100),payload_hash:z.string().length(64),state:foodStateSchema
 },a=>commerce.addGenieItems(userId,a.items,a.request_id,a.payload_hash,budgetLimit,a.state));
 tool('mutate_genie_cart','Update a referenced cart item with retry protection.',{
  dish_id:z.string(),quantity:z.number().int().min(0).max(20),mode:z.enum(['add','set']),
  request_id:z.string().min(1).max(100),payload_hash:z.string().length(64)
 },a=>commerce.changeCart(userId,a.dish_id,a.quantity,a.mode,budgetLimit,{requestId:a.request_id,payloadHash:a.payload_hash}));
 tool('search_restaurants','Search compatible restaurants and matching dishes. Prices in rupees for filters.',commerce.searchSchema.shape,async a=>{const r=await commerce.search(userId,{...a,...(budgetLimit!==undefined?{max_price:Math.min(a.max_price??Infinity,Math.max(0.01,budgetLimit-29))}:{})});return {...r,restaurants:r.restaurants.map(x=>({...x,dishes:x.dishes.slice(0,5)}))}});
 tool('get_menu','Get restaurant menu and safety status.',{restaurant_id:z.string()},async a=>commerce.menu(userId,a.restaurant_id,cityScoped?(await commerce.profile(userId)).city:undefined));
 tool('get_dish','Read verified dish attributes in the current delivery city.',{dish_id:z.string()},async a=>{
  const p=await commerce.profile(userId);
  const d=await commerce.db.dish.findFirst({where:{id:a.dish_id,restaurant:{city:p.city}}});
  return d??commerce.fail('NOT_FOUND','Dish not found in the selected city',404);
 });
 tool('add_to_cart','Add a compatible dish to the current cart.',{dish_id:z.string(),quantity:z.number().int().min(1).max(20)},a=>commerce.changeCart(userId,a.dish_id,a.quantity,'add',budgetLimit));
 tool('view_cart','View current cart, totals in paise and validation.',{},()=>commerce.getCart(userId));
 tool('preview_order','Validate cart and create an expiring confirmation. Wait for human approval before placement.',{},()=>commerce.preview(userId,budgetLimit,conversationId));
 tool('place_order','Place an order only after the client has obtained explicit human approval of this preview.',{confirmation_id:z.string().uuid()},a=>commerce.place(userId,a.confirmation_id,budgetLimit,conversationId));
 tool('confirm_high_value','Record additional human approval for an order above ₹2,000 after a separate explicit confirmation.',{confirmation_id:z.string().uuid()},a=>commerce.approveHighValue(userId,a.confirmation_id));
 tool('track_order','Track an order belonging to the authenticated user.',{order_id:z.string()},a=>commerce.orderFor(userId,a.order_id));
 tool('cancel_order','Cancel a placed or accepted order.',{order_id:z.string(),reason:z.string().max(300).optional()},a=>commerce.cancel(userId,a.order_id));
 tool('update_cart','Set quantity for a dish, or zero to remove it.',{dish_id:z.string(),quantity:z.number().int().min(0).max(20)},a=>commerce.changeCart(userId,a.dish_id,a.quantity,'set',budgetLimit));
 tool('replace_cart','Replace one cart dish with another, preserving quantity.',{old_id:z.string(),new_id:z.string()},a=>commerce.replaceCart(userId,a.old_id,a.new_id,budgetLimit));
 tool('clear_cart','Clear the current cart when requested by the user.',{},()=>commerce.clearCart(userId));
 tool('get_user_profile','Read current dietary preferences and budget.',{},()=>commerce.profile(userId));
 tool('get_order_history','List recent orders.',{},()=>commerce.db.order.findMany({where:{userId},include:{items:true},orderBy:{createdAt:'desc'},take:20}));
 return m;
}
