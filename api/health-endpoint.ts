import {app} from '../server/app.js';

export default function handler(req:any,res:any){
 req.url='/health';
 return app(req,res);
}
