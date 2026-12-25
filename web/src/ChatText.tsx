import {Fragment} from 'react';
function inline(text:string){
 return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((part,i)=>
  part.startsWith('**')&&part.endsWith('**')?<strong key={i}>{part.slice(2,-2)}</strong>:
  part.startsWith('*')&&part.endsWith('*')?<em key={i}>{part.slice(1,-1)}</em>:<Fragment key={i}>{part}</Fragment>);
}
export function ChatText({text}:{text:string}){
 const lines=text.split('\n');const blocks:React.ReactNode[]=[];
 for(let i=0;i<lines.length;){
  const line=lines[i].trim();
  if(!line){i++;continue}
  if(/^[-*]\s+|^\d+\.\s+/.test(line)){
   const ordered=/^\d+\.\s+/.test(line),items:React.ReactNode[]=[];
   while(i<lines.length&&(/^[-*]\s+|^\d+\.\s+/.test(lines[i].trim()))){
    items.push(<li key={i}>{inline(lines[i].trim().replace(/^(?:[-*]|\d+\.)\s+/,''))}</li>);i++;
   }
   blocks.push(ordered?<ol key={'l'+i}>{items}</ol>:<ul key={'l'+i}>{items}</ul>);
  }else{
   blocks.push(<p key={i}>{inline(line.replace(/^#{1,6}\s+/,''))}</p>);i++;
  }
 }
 return <div className="chat-text">{blocks}</div>;
}
