import {app} from '../server/app.js';

// Vercel preserves the original /api path for this catch-all function.
export default function handler(req:any,res:any){
 return app(req,res);
}
