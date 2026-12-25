import {writeFile} from 'node:fs/promises';
import {catalogueClassification,foodIndex} from '../server/food-search.js';
const audit=catalogueClassification();
if(audit.total!==3000||audit.review.length)throw new Error('Classification incomplete: '+JSON.stringify(audit));
await writeFile('data/food-classification.json',JSON.stringify({version:1,source:'official/twiggy_genie_v1',audit,records:foodIndex},null,2)+'\n');
console.log(JSON.stringify(audit));
