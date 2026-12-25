import sharp from 'sharp';
import {mkdir} from 'node:fs/promises';
const categories={'south-indian':'dosa','chinese':'chinese','north-indian':'curry','healthy':'salad','desserts':'dessert'};
await mkdir('web/public/categories',{recursive:true});
for(const [category,source] of Object.entries(categories)){
 await sharp('web/public/food/'+source+'.jpg').resize({width:480,height:480,fit:'cover'}).webp({quality:82}).toFile('web/public/categories/'+category+'.webp');
}
const source='assets/generated-sheets/categories-hero.png';
const {width,height}=await sharp(source).metadata();
for(const [i,name] of ['biryani','street-food','seafood','hero'].entries()){
 const col=i%2,row=Math.floor(i/2),left=Math.round(col*width/2)+3,top=Math.round(row*height/2)+3;
 const tile=sharp(source).extract({left,top,width:Math.floor(width/2)-6,height:Math.floor(height/2)-6});
 if(name==='hero')await tile.webp({quality:85}).toFile('web/public/categories/hero.webp');
 else await tile.resize(480,480,{fit:'cover'}).webp({quality:82}).toFile('web/public/categories/'+name+'.webp');
}
