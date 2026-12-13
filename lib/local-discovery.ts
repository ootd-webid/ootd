import type {Product} from './catalog-types';
export const discoveryKey='ootd-discovery-v1';
export const discoveryEvent='ootd-discovery-changed';
const ttl=30*86400000,limit=30;
type Visit={id:string;at:number};
export type Discovery={enabled:boolean;recent:Visit[]};
export const emptyDiscovery=():Discovery=>({enabled:false,recent:[]});
export function parseDiscovery(raw:unknown,now=Date.now()):Discovery{
 if(!raw||typeof raw!=='object')return emptyDiscovery();
 const v=raw as Partial<Discovery>;
 if(v.enabled!==true)return emptyDiscovery();
 const recent:Visit[]=[],seen=new Set<string>();
 for(const row of (Array.isArray(v.recent)?v.recent.slice(0,limit):[])){
  if(!row||typeof row.id!=='string'||!row.id.length||row.id.length>128||seen.has(row.id)||!Number.isFinite(row.at)||row.at>now||row.at<now-ttl)continue;
  seen.add(row.id);recent.push({id:row.id,at:row.at});
 }
 return {enabled:true,recent:recent.sort((a,b)=>b.at-a.at)};
}
export function readDiscovery():Discovery{
 try{return parseDiscovery(JSON.parse(localStorage.getItem(discoveryKey)||'null'));}catch{return emptyDiscovery();}
}
function writeDiscovery(value:Discovery){
 try{if(value.enabled)localStorage.setItem(discoveryKey,JSON.stringify(value));else localStorage.removeItem(discoveryKey);window.dispatchEvent(new Event(discoveryEvent));}catch{}
}
export function setDiscoveryEnabled(enabled:boolean){writeDiscovery(enabled?{...readDiscovery(),enabled:true}:emptyDiscovery());}
export function clearDiscovery(){const state=readDiscovery();writeDiscovery({...state,recent:[]});}
export function addRecent(state:Discovery,id:string,now=Date.now()):Discovery{
 const clean=parseDiscovery(state,now);
 if(!clean.enabled||typeof id!=='string'||!id.length||id.length>128)return clean;
 return {...clean,recent:[{id,at:now},...clean.recent.filter(v=>v.id!==id)].slice(0,limit)};
}
export function rememberProduct(id:string){const state=readDiscovery();if(state.enabled)writeDiscovery(addRecent(state,id));}
export function recentProducts<T extends Product>(products:T[],state:Discovery):T[]{
 const order=new Map(state.recent.map((v,i)=>[v.id,i]));
 return state.enabled?products.filter(p=>p.status==='active'&&order.has(p.id)).sort((a,b)=>order.get(a.id)!-order.get(b.id)!):[];
}
export function discoveryRank<T extends Product>(items:T[],catalog:Product[],state:Discovery,saved:readonly string[]):T[]{
 const baseline=[...items].sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||a.id.localeCompare(b.id));
 if(!state.enabled)return baseline;
 const refs=new Map(catalog.filter(p=>p.status==='active').map(p=>[p.id,p]));
 const weights=new Map<string,number>();
 for(const id of saved.slice(0,100))if(refs.has(id))weights.set(id,4);
 for(const [i,v] of state.recent.entries())if(refs.has(v.id))weights.set(v.id,(weights.get(v.id)||0)+Math.max(1,3-i/10));
 if(!weights.size)return baseline;
 const score=(p:T)=>{
  if(p.status!=='active')return -1;
  let result=0;
  for(const [id,w] of weights){
   const ref=refs.get(id)!;
   if(p.id===id)continue;
   const compatible=ref.audience===p.audience||!ref.audience||!p.audience||ref.audience==='unknown'||p.audience==='unknown'||(ref.audience!=='kids'&&p.audience!=='kids'&&(ref.audience==='unisex'||p.audience==='unisex'));
   if(!compatible||p.category_id!==ref.category_id)continue;
   const priceFit=p.price>0&&ref.price>0?Math.min(p.price,ref.price)/Math.max(p.price,ref.price):0;
   result+=w*(3+priceFit+(p.audience===ref.audience?1:0));
  }
  return result;
 };
 const scores=new Map(baseline.map(p=>[p.id,score(p)]));
 return baseline.sort((a,b)=>scores.get(b.id)!-scores.get(a.id)!);
}
