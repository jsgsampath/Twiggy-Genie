import {app} from '../server/app.js';

export default function handler(req:any,res:any){
 const url=new URL(req.url??'/','http://localhost');
 const path=url.searchParams.get('__twiggy_path')??req.query?.__twiggy_path;
 url.searchParams.delete('__twiggy_path');
 if(typeof path==='string'){
  const target=path==='__mcp'?'/mcp':path==='__health'?'/health':'/api/'+path;
  req.url=target+(url.searchParams.size?'?'+url.searchParams.toString():'');
 }
 return app(req,res);
}
