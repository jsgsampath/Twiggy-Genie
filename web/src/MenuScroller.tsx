import {useEffect,useRef,useState,type ReactNode} from 'react';
type Section={id:string;label:string;content:ReactNode};
export function MenuScroller({sections,recommendations}:{sections:Section[];recommendations:{id:string;name:string}[]}){
 const scroller=useRef<HTMLDivElement>(null),nav=useRef<HTMLElement>(null);
 const target=useRef<string|null>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const [active,setActive]=useState('');
 const signature=sections.map(s=>s.id).join('|');
 useEffect(()=>{
  const el=scroller.current;if(!el)return;
  let frame=0;
  function update(){
   if(!el||target.current)return;
   const top=el.getBoundingClientRect().top;
   let current=sections[0]?.id??'';
   for(const section of sections){
    const node=document.getElementById(section.id);
    if(node&&node.getBoundingClientRect().top<=top+12)current=section.id;
   }
   if(el.scrollTop+el.clientHeight>=el.scrollHeight-2&&el.scrollTop>0)current=sections.at(-1)?.id??current;
   setActive(current);
  }
  function scroll(){cancelAnimationFrame(frame);frame=requestAnimationFrame(update)}
  el.addEventListener('scroll',scroll,{passive:true});window.addEventListener('resize',scroll);
  el.scrollTop=0;target.current=null;setActive(sections[0]?.id??'');scroll();
  return()=>{cancelAnimationFrame(frame);el.removeEventListener('scroll',scroll);window.removeEventListener('resize',scroll)};
 // Section IDs define the layout. Content can change without resetting the user's scroll.
 },[signature]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current)},[]);
 useEffect(()=>{
  const link=nav.current?.querySelector<HTMLElement>('[aria-current="location"]');
  if(!link||!nav.current)return;
  const bar=nav.current,box=bar.getBoundingClientRect(),item=link.getBoundingClientRect();
  if(item.left<box.left)bar.scrollLeft-=box.left-item.left+8;
  else if(item.right>box.right)bar.scrollLeft+=item.right-box.right+8;
 },[active]);
 function release(){target.current=null;if(timer.current)clearTimeout(timer.current)}
 function go(id:string,sectionId?:string){
  const el=scroller.current,node=document.getElementById(id);
  if(!el||!node||!el.contains(node))return;
  release();
  const section=sectionId??id;
  target.current=section;setActive(section);
  const top=el.scrollTop+node.getBoundingClientRect().top-el.getBoundingClientRect().top;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollTo({top,behavior:reduced?'instant':'smooth'});
  timer.current=setTimeout(release,reduced?0:900);
 }
 return <div className="menu-scroller-layout">
  <nav ref={nav} className="menu-category-bar" aria-label="Menu categories">
   {sections.map(s=><a key={s.id} href={'#'+s.id} aria-current={active===s.id?'location':undefined}
    onClick={e=>{e.preventDefault();go(s.id)}}>{s.label}</a>)}
  </nav>
  <div className="menu-scroll-content" ref={scroller} tabIndex={0} role="region" aria-label="Restaurant menu items"
   onWheel={release} onTouchStart={release} onPointerDown={release} onKeyDown={release}>
   {!!recommendations.length&&<div className="recommend-links"><b>Recommended by rating</b><div>
    {recommendations.map(d=><a key={d.id} href={'#dish-'+d.id} onClick={e=>{
     e.preventDefault();const node=document.getElementById('dish-'+d.id);
     const section=node?.closest<HTMLElement>('[data-menu-section]');
     if(node)go(node.id,section?.id);
    }}>{d.name}</a>)}
   </div></div>}
   {!sections.length&&<p>No dishes match your filters.</p>}
   {sections.map(s=><section className="menu-group" id={s.id} data-menu-section key={s.id}>
    <h2>{s.label}</h2>{s.content}
   </section>)}
  </div>
 </div>;
}
