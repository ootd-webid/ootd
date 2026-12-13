import type {Product} from './catalog-types';
// Retire the old opt-in visit history; only explicit favorites guide recommendations.
export function clearLegacyDiscovery(){try{localStorage.removeItem('ootd-discovery-v1');}catch{}}
export function discoveryRank<T extends Product>(items:T[],catalog:Product[],saved:readonly string[]):T[]{
 const baseline=[...items].sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||a.id.localeCompare(b.id));
 const refs=new Map(catalog.filter(p=>p.status==='active').map(p=>[p.id,p]));
 const weights=new Map<string,number>();
 for(const id of saved.slice(0,100))if(refs.has(id))weights.set(id,4);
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
