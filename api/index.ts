import {app} from '../server/app.js';
import {parse} from 'node:querystring';

export default function handler(req:any,res:any){
 const url=new URL(req.url??'/','http://localhost');
 const path=url.searchParams.get('__twiggy_path')??req.query?.__twiggy_path;
 url.searchParams.delete('__twiggy_path');
 if(typeof path==='string'){
  url.searchParams.delete('path');
  const target=path==='__mcp'?'/mcp':path==='__health'?'/health':'/api/'+path;
  req.url=target+(url.searchParams.size?'?'+url.searchParams.toString():'');
  // Vercel's pre-parsed query includes rewrite parameters. Express must see
  // only the customer's original query string.
  Object.defineProperty(req,'query',{value:parse(url.search.slice(1)),writable:true,configurable:true});
 }
 return app(req,res);
}
