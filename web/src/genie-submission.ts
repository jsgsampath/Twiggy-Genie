import type {NavigateFunction} from 'react-router-dom';

export type GenieSubmission={id:string;text:string};
export function createSubmission(value:string):GenieSubmission|null{
 const text=value.trim();
 return text?{id:crypto.randomUUID(),text}:null;
}
export function openGenie(nav:NavigateFunction,value:string){
 const submission=createSubmission(value);
 if(submission)nav('/genie',{state:{submission}});
}
export function wasConsumed(id:string){
 return sessionStorage.getItem('twiggy-genie-submission:'+id)==='1';
}
export function consumeSubmission(id:string){
 sessionStorage.setItem('twiggy-genie-submission:'+id,'1');
}
