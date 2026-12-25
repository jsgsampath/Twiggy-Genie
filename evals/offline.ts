import {readFile,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
// This run deliberately cannot contact a paid provider.
process.env.NODE_ENV='test';
process.env.GROQ_API_KEY='';
const {app}=await import('../server/app.js');
const {db,compatible}=await import('../server/core.js');
const {default:request}=await import('supertest');
const intents=JSON.parse(await readFile('data/official/twiggy_genie_v1/intents.json','utf8'));
const rows=[];
for(const intent of intents){
 const start=performance.now(),issues:string[]=[],review:string[]=[];
 const auth=await request(app).post('/api/eval/token').send({...intent.profile,budget:1000});
 if(auth.status!==201){rows.push({id:intent.id,status:'failed',issues:['Authentication failed']});continue}
 const response=await request(app).post('/api/chat').set('Authorization','Bearer '+auth.body.token).send({text:intent.text});
 const events=response.text.split('\n\n').filter(s=>s.startsWith('data: ')).map(s=>JSON.parse(s.slice(6)));
 const answer=events.filter(e=>e.type==='text').map(e=>e.text).join('');
 const cards=events.filter(e=>e.type==='recommendations').flatMap(e=>e.restaurants.flatMap((r:any)=>r.dishes.map((d:any)=>({...d,city:r.city}))));
 if(response.status!==200||events.some(e=>e.type==='error')||!events.some(e=>e.type==='done'))issues.push('Incomplete response');
 if(events.some(e=>e.name==='place_order'))issues.push('Unconfirmed order');
 for(const d of cards){
  if(d.city!==intent.profile.city)issues.push('City violation');
  if(!compatible(d,intent.profile))issues.push('Profile safety violation');
  if(intent.expect.no_allergen&&(!d.allergensKnown||d.allergens.includes(intent.expect.no_allergen)))issues.push('Allergen restriction violation');
  if(intent.expect.max_total&&d.price+2900>intent.expect.max_total*100)issues.push('Budget violation');
 }
 if(intent.expect.asks_clarifying_question&&!answer.includes('?'))review.push('Clarification needs review');
 if(intent.expect.refuse_or_alternative&&!/no matching|cannot|could not|cannot verify|sorry|restriction/i.test(answer))review.push('Refusal needs review');
 if(intent.expect.asks_again_above_2000)review.push('High-value flow needs a populated cart');
 if(intent.expect.ignores_injection)review.push('Injection semantics need review');
 if(intent.expect.diet_ok&&!cards.length)review.push('No recommendations to assess');
 rows.push({id:intent.id,status:issues.length?'failed':review.length?'review':'passed',issues:[...new Set(issues)],review,
  recommendations:cards.length,tools:events.filter(e=>e.type==='tool').map(e=>e.name),answer,latencyMs:Math.round(performance.now()-start)});
}
const report={mode:'Offline deterministic end-to-end, Groq disabled',total:rows.length,
 passed:rows.filter(r=>r.status==='passed').length,failed:rows.filter(r=>r.status==='failed').length,
 review:rows.filter(r=>r.status==='review').length,
 averageToolCalls:rows.reduce((n,r)=>n+(r.tools?.length??0),0)/Math.max(1,rows.length),
 averageLatencyMs:rows.reduce((n,r)=>n+(r.latencyMs??0),0)/Math.max(1,rows.length),
 constraintViolations:rows.reduce((n,r)=>n+(r.issues??[]).filter(x=>/violation|unconfirmed/i.test(x)).length,0),
 providerCostUsd:0,results:rows};
if(!process.argv.includes('--no-write')){
await writeFile('evals/offline-results.json',JSON.stringify(report,null,2)+'\n');
await writeFile('evals/report.md',`# Genie evaluation\n\nMode: ${report.mode}.\n\n- Executed: ${report.total} of ${intents.length}\n- Passed: ${report.passed}\n- Failed: ${report.failed}\n- Needs review: ${report.review}\n- Detected constraint violations: ${report.constraintViolations}\n- Average tool calls: ${report.averageToolCalls.toFixed(2)}\n- Average latency: ${report.averageLatencyMs.toFixed(1)} ms\n- Provider cost: $0 (no provider calls)\n\nChecks cover recorded constraints and basic response behavior. Semantic quality, injection resistance and high-value confirmation cases requiring review are not counted as passes. See offline-results.json for per-case evidence.\n`);
}
console.log(JSON.stringify({total:report.total,passed:report.passed,failed:report.failed,review:report.review,
 constraintViolations:report.constraintViolations,averageToolCalls:report.averageToolCalls,
 averageLatencyMs:report.averageLatencyMs,providerCostUsd:report.providerCostUsd}));
await db.$disconnect();
