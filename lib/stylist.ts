import type {Product} from './catalog-types';
import {findFashion,emptyFinder,parseFinderBudget,type FinderPreferences} from './fashion-finder';
import {matchLocalCatalog,parseLocalCatalogQuery} from './contextual-catalog-search';
import {discoveryRank} from './local-discovery';
import {rankRelated} from './recommendations';
import {validSlug} from './seo-content';

export const occasions=['Kondangan','Kerja','Kuliah','Hangout','Ibadah','Keluarga'] as const;
export const styles=['Elegan','Kasual','Simpel','Longgar'] as const;
export type StylistPrefs=FinderPreferences&{occasion:string;style:string};
export const emptyStylist:StylistPrefs={...emptyFinder,occasion:'',style:''};
export const stylistPreferenceKey='ootd-stylist-preferences-v1';
export function sanitizeStylist(input:unknown):StylistPrefs{
 const v=input&&typeof input==='object'?input as Record<string,unknown>:{};
 const str=(k:string,max=80)=>typeof v[k]==='string'?(v[k] as string).slice(0,max):'';
 const occasion=str('occasion'),style=str('style'),audience=str('audience');
 return {...emptyStylist,occasion:occasions.some(o=>o===occasion)?occasion:'',style:styles.some(s=>s===style)?style:'',audience:['women','men','kids','unisex'].includes(audience)?audience:'',category:str('category'),budget:str('budget',9),color:str('color'),...(str('size')?{size:str('size')}:{})};
}
export function readStylist():StylistPrefs{try{return sanitizeStylist(JSON.parse(localStorage.getItem(stylistPreferenceKey)??'null'));}catch{return {...emptyStylist};}}
export function storeStylist(p:StylistPrefs|null){try{if(p===null)localStorage.removeItem(stylistPreferenceKey);else localStorage.setItem(stylistPreferenceKey,JSON.stringify(sanitizeStylist(p)));return true;}catch{return false;}}
const eligible=(p:Product)=>p.status==='active'&&Number.isSafeInteger(p.price)&&p.price>0&&validSlug(p.slug);
// Recognize category-specific uses even when the seller omitted the occasion keyword.
const occasionTypes:Record<string,RegExp>={
 Ibadah:/\b(mukena|peci|kopiah|songkok|sarung|sirwal|koko|kurta|jubah|sajadah|khimar)\b/i,
 Kerja:/\b(blouse|blus|kemeja|blazer|loafers|tunik|celana bahan)\b/i,
 Kuliah:/\b(backpack|ransel|totebag|sneakers|kemeja|tunik)\b/i,
 Hangout:/\b(sneakers|sandal|sling bag|hoodie|kaos|jeans)\b/i
};
const matchText=(p:Product,word:string)=>!word||Boolean(occasionTypes[word]?.test(p.name))||matchLocalCatalog(p,'',parseLocalCatalogQuery(word));
function diverse(items:Product[]){
 const groups=new Map<string,Product[]>();
 for(const p of items){const kind=typeOf(p)||p.category_id;const group=groups.get(kind)??[];group.push(p);groups.set(kind,group);}
 const result:Product[]=[];while(groups.size){for(const [kind,group] of groups){result.push(group.shift()!);if(!group.length)groups.delete(kind);}}
 return result;
}
export function stylistMatches(products:Product[],prefs:StylistPrefs,saved:readonly string[]=[]){
 if(parseFinderBudget(prefs.budget)===undefined)return {exact:[],alternatives:[]};
 const base=findFashion(products.filter(eligible),prefs);
 const scores=new Map(base.map(p=>[p.id,Number(Boolean(prefs.occasion)&&matchText(p,prefs.occasion))+Number(Boolean(prefs.style)&&matchText(p,prefs.style))]));
 const wanted=Number(Boolean(prefs.occasion))+Number(Boolean(prefs.style));
 const exact=base.filter(p=>scores.get(p.id)===wanted);
 const alternatives=discoveryRank(base.filter(p=>scores.get(p.id)!<wanted),products,saved).sort((a,b)=>scores.get(b.id)!-scores.get(a.id)!);
 return {exact:diverse(discoveryRank(exact,products,saved)).slice(0,24),alternatives:alternatives.slice(0,6)};
}
const themes=[{title:'Nuansa netral',palette:'netral'},{title:'Warna bumi',palette:'bumi'},{title:'Sentuhan lembut',palette:'lembut'}] as const;
export function jakartaDay(date:Date){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);}
export function dailyEdit(products:Product[],prefs:StylistPrefs,saved:readonly string[],date:Date){
 const day=jakartaDay(date);
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Jakarta',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(date);
 const n=(type:string)=>Number(parts.find(x=>x.type===type)?.value??0);
 const offset=Math.floor(Date.UTC(n('year'),n('month')-1,n('day'))/86400000);
 const base=stylistMatches(products,prefs,saved).exact;
 for(let i=0;i<themes.length;i++){const theme=themes[(offset+i)%themes.length];const eligible=new Set(findFashion(base,{...emptyFinder,palette:theme.palette}).map(p=>p.id));const items=base.filter(p=>eligible.has(p.id));if(items.length)return {day,title:theme.title,items:items.slice(0,4)};}
 return {day,title:'Pilihan katalog hari ini',items:base.slice(0,4)};
}
const garmentTypes=['gamis','abaya','mukena','koko','sarung','peci','kopiah','songkok','sirwal','kurta','jubah','sajadah','khimar','pashmina','bergo','hijab','jilbab','blouse','blus','celana','rok','polo','tas','dress'];
function typeOf(p:Product){const name:string[]=p.name.toLocaleLowerCase('id').match(/[\p{L}\p{N}]+/gu)??[];return garmentTypes.find(t=>name.includes(t))??'';}
export function comparisonChoices(products:Product[],selected:Product[],filter:string,saved:string[]){
 const first=selected[0],kind=first&&typeOf(first);
 const weight=(p:Product)=>first&&p.category_id===first.category_id?(kind&&typeOf(p)===kind?2:1):0;
 const items=products.filter(p=>['active','soldout'].includes(p.status)&&validSlug(p.slug)&&!selected.some(x=>x.id===p.id));
 if(filter==='Tersimpan')return items.filter(p=>saved.includes(p.id));
 if(filter==='Termurah')return items.filter(p=>p.price>0).sort((a,b)=>a.price-b.price);
 if(filter==='Serupa'&&first)return items.filter(p=>weight(p)>0).sort((a,b)=>weight(b)-weight(a));
 return items;
}
export function comparisonGap(items:Product[]){
 const prices=items.map(p=>p.price).filter(v=>Number.isSafeInteger(v)&&v>0);
 return prices.length===items.length&&prices.length>1?Math.max(...prices)-Math.min(...prices):null;
}
export function cheaperAlternatives(current:Product,products:Product[]){
 if(!Number.isSafeInteger(current.price)||current.price<=0)return [];
 const kind=typeOf(current);
 return rankRelated(current,products.filter(p=>eligible(p)&&p.category_id===current.category_id&&p.price<current.price&&(!kind||typeOf(p)===kind)),[],6).sort((a,b)=>a.price-b.price||a.id.localeCompare(b.id));
}
export function toggleComparison(ids:readonly string[],id:string){return ids.includes(id)?ids.filter(x=>x!==id):ids.length<3?[...ids,id]:[...ids];}
export function comparisonItems(ids:readonly string[],products:Product[]){const map=new Map(products.filter(p=>['active','soldout'].includes(p.status)&&validSlug(p.slug)).map(p=>[p.id,p]));return [...new Set(ids)].slice(0,3).flatMap(id=>{const p=map.get(id);return p?[p]:[];});}
export function knownOccasions(p:Product){return occasions.filter(o=>matchText(p,o));}
