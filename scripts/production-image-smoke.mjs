import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {writeFile,mkdir} from 'node:fs/promises';
import {chromium} from '@playwright/test';
const port=await new Promise((resolve,reject)=>{const s=createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})});
const base='http://127.0.0.1:'+port;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let child,browser;const results=[];
async function start(){
 child=spawn(process.execPath,['dist/server/index.js'],{env:{...process.env,NODE_ENV:'production',PORT:String(port)},stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
 for(let i=0;i<100;i++){
  if(child.exitCode!==null)throw new Error('Server exited: '+output.slice(-500));
  try{if((await fetch(base+'/health')).ok)return}catch{}
  await delay(200);
 }
 throw new Error('Production server did not become healthy');
}
async function stop(){if(!child||child.exitCode!==null)return;const exited=new Promise(r=>child.once('exit',r));child.kill();await exited;child=undefined}
try{
 await mkdir('reports/screenshots',{recursive:true});await start();browser=await chromium.launch();
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.goto(base);await page.locator('.restaurant-card img').first().waitFor();
 await page.locator('.restaurant-card img').first().evaluate(img=>img.decode());
 await page.screenshot({path:'reports/screenshots/production-home.png'});
 const src=await page.locator('.restaurant-card img').first().getAttribute('src');
 const asset=await fetch(new URL(src,base));if(!asset.ok||!asset.headers.get('content-type')?.includes('image/webp'))throw new Error('Static image failed');
 await page.goto(base+'/restaurants/R001');await page.locator('.menu-item img').first().waitFor();await page.reload();
 await page.locator('.menu-item img').first().evaluate(img=>img.decode());results.push('Production home, menu, refresh and WebP serving passed');
 await stop();await start();const after=await fetch(new URL(src,base));if(!after.ok)throw new Error('Image unavailable after restart');
 results.push('Production server restart and image availability passed');
 await writeFile('reports/production-image-smoke.json',JSON.stringify({results},null,2)+'\n');
 console.log(results.join('\n'));
}finally{await browser?.close();await stop()}
