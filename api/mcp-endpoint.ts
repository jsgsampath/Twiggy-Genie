import {app} from '../server/app.js';

export default function handler(req:any,res:any){
 req.url='/mcp';
 return app(req,res);
}
