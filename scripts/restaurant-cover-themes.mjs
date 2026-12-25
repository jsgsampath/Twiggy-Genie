// Cover themes are illustrative only. Catalogue cuisine and menus remain unchanged.
const nameRules=[
 [/\bbiryani\b/i,'biryani'],[/\b(?:chaat|chat)\b/i,'chaat'],[/\b(?:sweet|sweets|mithai)\b/i,'sweets'],
 [/\bdosa\b/i,'dosa'],[/\bidli\b/i,'idli'],[/\btiffin\b/i,'south'],[/\btadka\b/i,'curry'],
 [/\b(?:chinese|noodles|dragon)\b/i,'chinese'],[/\b(?:tandoor|grill)\b/i,'tandoor'],
 [/\b(?:coastal|seafood)\b/i,'seafood'],[/\b(?:punjabi|andhra)\b/i,'curry'],
 [/\bbakery\b/i,'bakery'],[/\bice cream\b/i,'sweets'],[/\b(?:juice|green)\b/i,'healthy'],
 [/\bpizza\b/i,'pizza'],[/\bburger\b/i,'burger']
];
const cuisineThemes={'South Indian':'south','Chinese':'chinese','Biryani':'biryani','Street Food':'chaat','Healthy':'healthy','Desserts':'sweets','North Indian':'curry','Seafood':'seafood'};
export function restaurantTheme(r,menu=[],overrides={}){
 if(overrides[r.id])return overrides[r.id];
 for(const [pattern,theme] of nameRules)if(pattern.test(r.name))return theme;
 const counts=new Map();
 const dishRules=[[/biryani/i,'biryani'],[/\b(?:chaat|puri|pav|dabeli)\b/i,'chaat'],[/\b(?:dosa)\b/i,'dosa'],[/\b(?:idli)\b/i,'idli'],[/\b(?:jamun|rasmalai|custard|chikki|brownie)\b/i,'sweets'],[/\b(?:noodles|manchurian|schezwan|kung pao|chilli paneer|egg fried rice)\b/i,'chinese'],[/\b(?:fish|crab|prawn|coastal)\b/i,'seafood'],[/\b(?:salad|sprouts|quinoa|millet|grilled chicken bowl)\b/i,'healthy'],[/\b(?:paratha|paneer|dal|chicken|rogan josh|jeera rice|chole)\b/i,'curry']];
 for(const d of menu)for(const [pattern,theme] of dishRules)if(pattern.test(d.name)){counts.set(theme,(counts.get(theme)??0)+1);break}
 if(counts.size)return [...counts].sort((a,b)=>b[1]-a[1]||Number(b[0]===cuisineThemes[r.cuisine])-Number(a[0]===cuisineThemes[r.cuisine])||a[0].localeCompare(b[0]))[0][0];
 return cuisineThemes[r.cuisine]??'south';
}
