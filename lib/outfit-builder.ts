import type {Product} from './catalog-types';
import {parseFinderBudget} from './fashion-finder';
import {isAudience} from '../supabase/functions/ootd-caption/audience';
import {validSlug} from './seo-content';
import {discoveryRank} from './local-discovery';
import {matchLocalCatalog,parseLocalCatalogQuery} from './contextual-catalog-search';
export const slots=['core','bottom','hijab','bag','shoes','accessory'] as const;
export type Slot=typeof slots[number];
export const slotLabels:Record<Slot,string>={core:'Pakaian inti',bottom:'Bawahan',hijab:'Hijab',bag:'Tas',shoes:'Alas kaki',accessory:'Aksesori'};
export type Category={id:string;name:string};
export type Outfit=Partial<Record<Slot,string>>;
const norm=(s:string)=>s.toLocaleLowerCase('id').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const has=(s:string,pattern:RegExp)=>pattern.test(s);
export function outfitKind(p:Product,categories:Category[]):Slot|'onepiece'|null{
 const name=norm(p.name),cat=norm(categories.find(c=>c.id===p.category_id)?.name??'');
 if(has(name,/\b(mukena|sajadah|sarung tangan|setelan|set outfit|one set)\b/))return null;
 if(has(name,/\b(gamis|abaya|dress|jubah|kaftan)\b/)||has(cat,/^(gamis|abaya|dress)$/))return 'onepiece';
 if(has(name,/\b(hijab|jilbab|pashmina|bergo|kerudung|khimar)\b/)||cat==='hijab')return 'hijab';
 if(has(name,/\b(tas|handbag|slingbag|tote bag|shoulder bag|backpack)\b/)||cat==='tas')return 'bag';
 if(has(name,/\b(sepatu|sandal|heels|sneakers|loafers|flat shoes)\b/)||cat==='sepatu')return 'shoes';
 if(has(name,/\b(celana|kulot|rok|sarung|pants|skirt)\b/)||cat==='bawahan')return 'bottom';
 if(has(name,/\b(peci|kopiah|topi|jam tangan|bros|ikat pinggang)\b/)||cat==='aksesoris'||cat==='aksesori')return 'accessory';
 if(has(name,/\b(koko|kemeja|blus|blouse|baju|tunik|polo|kaos|shirt|atasan)\b/)||cat==='atasan')return 'core';
 return null;
}
const knownAudience=(p:Product)=>isAudience(p.audience)&&p.audience!=='unknown';
export function fitsOutfitAudience(p:Product,audience:string){return !audience||p.audience===audience||(audience!=='kids'&&p.audience==='unisex');}
export function outfitCompatible(a:Product,b:Product){
 if(!knownAudience(a)||!knownAudience(b))return false;
 return a.audience===b.audience||(a.audience!=='kids'&&b.audience!=='kids'&&(a.audience==='unisex'||b.audience==='unisex'));
}
export const usable=(p:Product)=>p.status==='active'&&Number.isSafeInteger(p.price)&&p.price>0&&validSlug(p.slug);
export function outfitItems(outfit:Outfit,products:Product[]){const map=new Map(products.map(p=>[p.id,p]));return slots.flatMap(slot=>{const id=outfit[slot],p=id?map.get(id):undefined;return p?[{slot,p}]:[];});}
export function checkOutfit(outfit:Outfit,products:Product[],categories:Category[],budgetText:string,audience=''){
 const budget=parseFinderBudget(budgetText),rows=outfitItems(outfit,products),ids=slots.flatMap(s=>outfit[s]?[outfit[s]!]:[]);
 const total=rows.filter(x=>Number.isSafeInteger(x.p.price)&&x.p.price>0).reduce((sum,x)=>sum+x.p.price,0);
 let error='';
 if(budget===undefined)error='Masukkan anggaran yang valid.';
 else if(rows.length!==ids.length||rows.some(x=>!usable(x.p)))error='Ada produk yang tidak tersedia atau harga belum diketahui.';
 else if(new Set(ids).size!==ids.length||rows.some(x=>{const k=outfitKind(x.p,categories);return k!==x.slot&&!(x.slot==='core'&&k==='onepiece');}))error='Ada slot yang tidak sesuai.';
 else if(rows.some(x=>!fitsOutfitAudience(x.p,audience)))error='Produk tidak sesuai segmen yang dipilih.';
 else if(rows.some((x,i)=>rows.slice(i+1).some(y=>!outfitCompatible(x.p,y.p))))error='Segmen produk belum dapat dipadukan.';
 else if(outfit.bottom&&rows.some(x=>x.slot==='core'&&outfitKind(x.p,categories)==='onepiece'))error='Gamis atau dress tidak memerlukan slot bawahan.';
 else if(budget!==null&&total>budget)error='Total melewati anggaran.';
 return {rows,total,budget,error,complete:!error&&ids.length>0&&rows.length===ids.length};
}
const normalizedColors=(p:Product)=>new Set((p.colors??[]).map(norm));
function colorScore(p:Product,others:Product[]){
 const colors=normalizedColors(p),neutral=['hitam','black','putih','white','krem','cream','beige','ivory','abu abu','grey','gray'];
 if(!colors.size)return 0;
 return others.reduce((sum,o)=>{const oc=normalizedColors(o);if(!oc.size)return sum;return sum+([...colors].some(c=>oc.has(c))?3:[...colors,...oc].some(c=>neutral.includes(c))?1:0);},0);
}
export function outfitOptions(slot:Slot,outfit:Outfit,products:Product[],categories:Category[],budget:string,audience='',occasion='',saved:readonly string[]=[]){
 const rest={...outfit};delete rest[slot];
 const others=outfitItems(rest,products).map(x=>x.p),parsed=parseFinderBudget(budget);
 if(parsed===undefined||checkOutfit(rest,products,categories,budget,audience).error)return [];
 const candidates=discoveryRank(products.filter(p=>{
  const k=outfitKind(p,categories);
  return usable(p)&&fitsOutfitAudience(p,audience)&&
   (k===slot||(slot==='core'&&k==='onepiece'))&&
   !others.some(o=>o.id===p.id)&&!checkOutfit({...rest,[slot]:p.id},[...others,p],categories,budget,audience).error;
 }),products,saved);
 const query=occasion?parseLocalCatalogQuery(occasion):null;
 const score=(p:Product)=>(query&&matchLocalCatalog(p,'',query)?5:0)+colorScore(p,others);
 const scores=new Map(candidates.map(p=>[p.id,score(p)]));
 return candidates.sort((a,b)=>scores.get(b.id)!-scores.get(a.id)!).slice(0,60);
}
export function buildOutfit(products:Product[],categories:Category[],budget:string,current:Outfit={},locked:readonly Slot[]=[],seed=0,audience='',occasion='',saved:readonly string[]=[]){
 const fixed:Outfit={};for(const slot of locked)if(current[slot])fixed[slot]=current[slot];
 const check=checkOutfit(fixed,products,categories,budget);
 if(check.error)return {outfit:current,error:check.error+' Lepas kunci atau sesuaikan anggaran.'};
 if(audience&&check.rows.some(x=>x.p.audience!==audience&&!(audience!=='kids'&&x.p.audience==='unisex')))return {outfit:current,error:'Produk terkunci tidak sesuai segmen.'};
  const result={...fixed};
 for(const slot of slots){
  if(locked.includes(slot))continue;
  if(slot==='bottom'&&result.core&&outfitKind(products.find(p=>p.id===result.core)!,categories)==='onepiece')continue;
  if(slot!=='core'&&!result.core)continue;
  const options=outfitOptions(slot,result,products,categories,budget,audience,occasion,saved);
  if(options.length){
   // For a two-piece outfit, prioritize a core with at least one viable bottom.
   // Preserve single-piece garments and incomplete sets where no match exists.
   const viable=slot==='core'&&!result.bottom?options.filter(p=>outfitKind(p,categories)==='onepiece'||outfitOptions('bottom',{...result,core:p.id},products,categories,budget,audience,occasion,saved).length>0):options;
   const choices=viable.length?viable:options;
   const limit=Math.min(3,choices.length);
   result[slot]=choices[((seed%limit)+limit)%limit].id;
  }
 }
 if(!result.core)return {outfit:fixed,error:'Belum ada pakaian inti sesuai pilihan.'};
 return {outfit:result,error:''};
}
export function outfitShareText(outfit:Outfit,products:Product[],categories:Category[],budget:string){
 const check=checkOutfit(outfit,products,categories,budget);
 if(!check.complete||!outfit.core)return '';
 const money=(n:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
 return ['OOTD — Wear Your Values.',...check.rows.map(({p})=>p.name+' · '+money(p.price)+'\nhttps://ootd.web.id/?produk='+encodeURIComponent(p.slug)),'Total estimasi: '+money(check.total)].join('\n');
}
