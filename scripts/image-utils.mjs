import {createHash} from 'node:crypto';
import sharp from 'sharp';
export const normalizeName = value => value.toLowerCase().trim().replace(/\s+/g,' ');
export function normalizeUrl(value) {
 const url = new URL(value);
 url.hash=''; url.search='';
 return url.toString();
}
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export async function perceptualHash(bytes) {
 const {data}=await sharp(bytes).resize(9,8,{fit:'fill'}).greyscale().raw().toBuffer({resolveWithObject:true});
 let bits=0n;
 for(let y=0;y<8;y++)for(let x=0;x<8;x++)bits=(bits<<1n)|BigInt(data[y*9+x]>data[y*9+x+1]);
 return bits.toString(16).padStart(16,'0');
}
export function distance(a,b) {
 let n=BigInt('0x'+a)^BigInt('0x'+b), count=0;
 while(n){count++;n&=n-1n}
 return count;
}
