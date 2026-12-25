import {ImageOff, Store, UtensilsCrossed} from 'lucide-react';
import {useState} from 'react';
import verified from './verified-images.json';
import aliases from './dish-image-aliases.json';

type Kind='dish'|'restaurant';
type Entry={path:string;small:string;source:string;artist:string;license:string;licenseUrl:string;generated:boolean};
const registry:Record<Kind,Record<string,Entry>>=verified;
const dishAliases:Record<string,string>=aliases;
export function imageEntry(kind:Kind,id:string){return registry[kind][id]??(kind==='dish'?registry.dish[dishAliases[id]]:undefined)}
export function CatalogImage({kind='dish',id,name,className='',imagePath}:{kind?:Kind;id:string;name:string;className?:string;imagePath?:string|null}){
 const entry=imageEntry(kind,id);
 // The reviewed registry wins if a stale API record disagrees with it.
 const src=imagePath===entry?.path?imagePath:entry?.path;
 const [failed,setFailed]=useState('');
 const [loaded,setLoaded]=useState('');
 const Icon=kind==='restaurant'?Store:UtensilsCrossed;
 return <div className={'catalog-image '+className} key={kind+id} data-entity-id={id} data-entity-type={kind} data-loading={!!entry&&failed!==entry.path&&loaded!==entry.path}>
  {entry&&failed!==entry.path?<img src={src} srcSet={entry.small+' 1x, '+entry.path+' 2x'} alt={name+(entry.generated?' · AI-generated illustration':' · illustrative photograph')} loading="lazy" decoding="async" onLoad={()=>setLoaded(entry.path)} onError={()=>setFailed(entry.path)}/>:
   <div className="catalog-placeholder" role="img" aria-label={name+' · photo pending verification'}>
    <span className="placeholder-icon"><Icon size={24}/></span>
    <strong>{name}</strong><small><ImageOff size={11}/> Photo pending</small>
   </div>}
 </div>;
}
export function ImageCredits(){
 return <main className="narrow page"><div className="panel"><h1>Image credits</h1>
 <p>Images are illustrative and do not depict verified restaurant servings. AI-generated scenes are identified below.</p>
 {Object.entries(registry).flatMap(([kind,entries])=>Object.entries(entries).map(([id,e])=><p key={kind+id}>
  {id} · {e.artist} · {!e.generated&&<><a className="text-link" href={e.source} target="_blank" rel="noreferrer">Source</a> · </>}<a className="text-link" href={e.licenseUrl} target="_blank" rel="noreferrer">{e.license}</a> · resized to WebP
 </p>))}
 <p>Category and banner photography is credited in the project asset documentation.</p></div></main>;
}
