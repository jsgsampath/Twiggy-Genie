import {afterEach,describe,expect,it,vi} from 'vitest';
import {createProvider,groqConfig} from '../server/provider.js';
const signal=()=>new AbortController().signal;
async function collect(){
 const out=[];
 for await(const chunk of createProvider().stream([{role:'user',content:'hello'}],[],signal()))out.push(chunk);
 return out;
}
function sse(lines:unknown[]){
 const bytes=new TextEncoder().encode(lines.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')+'data: [DONE]\n\n');
 return new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7));c.close()}}),{status:200});
}
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});
describe('Groq transport without external requests',()=>{
 it('rejects missing credentials and untrusted endpoints',()=>{
  vi.stubEnv('GROQ_API_KEY','');expect(()=>groqConfig()).toThrow(/GROQ_API_KEY/);
  vi.stubEnv('GROQ_API_KEY','test-only');vi.stubEnv('GROQ_BASE_URL','https://example.com');
  expect(()=>groqConfig()).toThrow(/GROQ_BASE_URL/);
 });
 it('streams text and assembles fragmented tool calls',async()=>{
  vi.stubEnv('GROQ_API_KEY','test-only');vi.stubEnv('GROQ_BASE_URL','https://api.groq.com/openai/v1');
  const fetchMock=vi.fn(async()=>sse([
   {choices:[{delta:{content:'Hello '}}]},
   {choices:[{delta:{tool_calls:[{index:0,id:'call_1',function:{name:'get_menu',arguments:'{"restaurant_'}}]}}]},
   {choices:[{delta:{tool_calls:[{index:0,function:{arguments:'id":"R001"}'}}]},finish_reason:'tool_calls'}]},
   {choices:[],usage:{prompt_tokens:10,completion_tokens:5,total_tokens:15}}
  ]));
  vi.stubGlobal('fetch',fetchMock);
  const chunks=await collect();
  expect(chunks).toContainEqual({text:'Hello '});
  expect(chunks).toContainEqual({calls:[{id:'call_1',type:'function',function:{name:'get_menu',arguments:'{"restaurant_id":"R001"}'}}]});
  expect(chunks).toContainEqual({usage:{prompt_tokens:10,completion_tokens:5,total_tokens:15}});
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const body=JSON.parse((fetchMock.mock.calls as unknown as [unknown,{body:string}][])[0][1].body);
  expect(body.include_reasoning).toBe(false);expect(body.reasoning_format).toBeUndefined();
 });
 it('reports authentication failures without retrying',async()=>{
  vi.stubEnv('GROQ_API_KEY','test-only');
  const fetchMock=vi.fn(async()=>new Response('',{status:401}));vi.stubGlobal('fetch',fetchMock);
  await expect(collect()).rejects.toThrow('authentication failed');expect(fetchMock).toHaveBeenCalledTimes(1);
 });
 it('retries rate limiting and reports exhaustion',async()=>{
  vi.stubEnv('GROQ_API_KEY','test-only');
  const fetchMock=vi.fn(async()=>new Response('',{status:429}));vi.stubGlobal('fetch',fetchMock);
  await expect(collect()).rejects.toThrow('rate limit');expect(fetchMock).toHaveBeenCalledTimes(3);
 },10000);
 it('rejects an interrupted stream',async()=>{
  vi.stubEnv('GROQ_API_KEY','test-only');
  vi.stubGlobal('fetch',vi.fn(async()=>new Response('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n')));
  await expect(collect()).rejects.toThrow('interrupted');
 });
});
