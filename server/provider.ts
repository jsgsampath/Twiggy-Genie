import {fail} from './core.js';
import {semanticJsonSchema,semanticInstruction,semanticSchema,type SemanticIntent} from './semantic-intent.js';
export type ToolCall={id:string;type:'function';function:{name:string;arguments:string}};
export type ChatMessage={role:'system'|'user'|'assistant'|'tool';content:string|null;tool_calls?:ToolCall[];tool_call_id?:string};
export type ToolDefinition={type:'function';function:{name:string;description?:string;parameters:unknown}};
export type ModelChunk={text?:string;calls?:ToolCall[];usage?:unknown};
export interface AgentProvider {
 stream(messages:ChatMessage[],tools:ToolDefinition[],signal:AbortSignal):AsyncIterable<ModelChunk>;
 understand(text:string,context:unknown,signal:AbortSignal):Promise<SemanticIntent>;
}
export function groqConfig(){
 if((process.env.AI_PROVIDER??'groq')!=='groq')return fail('AI_PROVIDER','AI_PROVIDER must be groq',503);
 const key=process.env.GROQ_API_KEY;
 if(!key||key==='YOUR_NEW_GROQ_API_KEY')return fail('AI_UNCONFIGURED','Set GROQ_API_KEY in the server .env file to enable Genie',503);
 const base=(process.env.GROQ_BASE_URL??'https://api.groq.com/openai/v1').replace(/\/$/,'');
 if(!/^https:\/\/api\.groq\.com\/openai\/v1$/.test(base)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/openai\/v1$/.test(base))
  return fail('AI_CONFIG','GROQ_BASE_URL must be the Groq API endpoint or a local test endpoint',503);
 return {key,base,model:process.env.GROQ_MODEL??'openai/gpt-oss-20b'};
}
class GroqProvider implements AgentProvider {
 async understand(text:string,context:unknown,signal:AbortSignal){
  const {key,base,model}=groqConfig();
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(30000)]);
  const body=JSON.stringify({model,stream:false,include_reasoning:false,reasoning_effort:'low',temperature:0,max_completion_tokens:1024,
    messages:[{role:'system',content:semanticInstruction+' Extract maxEta in minutes for delivery limits. Extract totalBudget for an order spending cap including fees, maxPrice for a per-dish price limit. For delegated choices use items [{dishName:"food",quantity:1}] and food null. Do not invent a dish name.',},{role:'user',content:JSON.stringify({message:text,context})}],
    response_format:{type:'json_schema',json_schema:{name:'genie_intent',strict:true,schema:semanticJsonSchema}}});
  let response:Response|undefined;
  for(let attempt=0;attempt<2;attempt++){
   response=await fetch(base+'/chat/completions',{method:'POST',signal:timeout,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body});
   if((response.status===429||response.status>=500)&&attempt===0){
    const seconds=Number(response.headers.get('retry-after')??0);await response.body?.cancel();
    await pause(Math.min(3000,Math.max(400,seconds*1000)),timeout);continue;
   }
   break;
  }
  if(!response)throw new Error('Groq response unavailable');
  if(!response.ok){
   await response.body?.cancel();
   throw new Error(response.status===401||response.status===403?'Groq authentication failed':response.status===429?'Groq rate limit reached':'Groq request failed ('+response.status+')');
  }
  const data=await response.json() as {choices?:{message?:{content?:string}}[]};
  const content=data.choices?.[0]?.message?.content;
  if(!content)throw new Error('Invalid Groq intent response');
  try{return semanticSchema.parse(JSON.parse(content))}catch{throw new Error('Invalid Groq intent response')}
 }
 async *stream(messages:ChatMessage[],tools:ToolDefinition[],signal:AbortSignal):AsyncIterable<ModelChunk>{
  const {key,base,model}=groqConfig();
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(60000)]);
  let response:Response|undefined;
  for(let attempt=0;attempt<3;attempt++){
   try{
    response=await fetch(base+'/chat/completions',{method:'POST',signal:timeout,
     headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
     body:JSON.stringify({model,messages,stream:true,stream_options:{include_usage:true},include_reasoning:false,reasoning_effort:'low',temperature:0.2,
      ...(tools.length?{tools,tool_choice:'auto',parallel_tool_calls:false}:{}),max_completion_tokens:2048})});
   }catch(error){
    if(timeout.aborted||attempt===2)throw new Error('Groq network request failed',{cause:error});
    await pause(300*2**attempt,timeout);continue;
   }
   if(response.ok)break;
   const status=response.status;
   await response.body?.cancel();
   if((status===429||status>=500)&&attempt<2){
    const seconds=Number(response.headers.get('retry-after')??0);
    await pause(Math.min(3000,Math.max(300*2**attempt,seconds*1000)),timeout);continue;
   }
   throw new Error(status===401||status===403?'Groq authentication failed':status===429?'Groq rate limit reached':status===404?'Groq model unavailable':'Groq request failed ('+status+')');
  }
  if(!response?.ok||!response.body)throw new Error('Groq response unavailable');
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buffer='',finished=false;const calls=new Map<number,ToolCall>();
  try{
   while(true){
    const {done,value}=await reader.read();if(done)break;
    buffer+=decoder.decode(value,{stream:true});
    let n:number;
    while((n=buffer.indexOf('\n'))>=0){
     const line=buffer.slice(0,n).trim();buffer=buffer.slice(n+1);
     if(!line.startsWith('data:'))continue;
     const data=line.slice(5).trim();if(data==='[DONE]'){finished=true;continue}
     let chunk:any;try{chunk=JSON.parse(data)}catch{throw new Error('Invalid Groq stream')}
     if(chunk.usage)yield {usage:chunk.usage};
     const choice=chunk.choices?.[0];if(!choice)continue;
     if(choice.delta?.content)yield {text:String(choice.delta.content)};
     for(const delta of choice.delta?.tool_calls??[]){
      const i=delta.index;if(!Number.isInteger(i)||i<0||i>15)throw new Error('Invalid tool stream');
      const call=calls.get(i)??{id:'',type:'function' as const,function:{name:'',arguments:''}};
      if(delta.id)call.id+=delta.id;
      if(delta.function?.name)call.function.name+=delta.function.name;
      if(delta.function?.arguments)call.function.arguments+=delta.function.arguments;
      if(call.function.arguments.length>32000)throw new Error('Tool arguments too large');
      calls.set(i,call);
     }
     if(choice.finish_reason){
      if(!['stop','tool_calls'].includes(choice.finish_reason))throw new Error('Groq response incomplete');
      finished=true;
     }
    }
   }
   if(!finished)throw new Error('Groq stream interrupted');
   if(calls.size){
    const result=[...calls.entries()].sort((a,b)=>a[0]-b[0]).map(([,c])=>c);
    if(result.some(c=>!c.id||!c.function.name||!c.function.arguments))throw new Error('Incomplete tool call');
    yield {calls:result};
   }
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 }
}
function pause(ms:number,signal:AbortSignal){return new Promise<void>((resolve,reject)=>{
 if(signal.aborted){reject(new Error('Request cancelled'));return}
 const abort=()=>{clearTimeout(timer);reject(new Error('Request cancelled'))};
 const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms);
 signal.addEventListener('abort',abort,{once:true});
})}
export function createProvider():AgentProvider{groqConfig();return new GroqProvider()}
