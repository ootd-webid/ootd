import type {AnalyticsReport,AnalyticsProduct} from './studio-analytics';
type CountRow={views:number;clicks:number};
export type BusinessAction={kind:'promote'|'review'|'explore';product:AnalyticsProduct;rate:number|null;baseline:number|null;reason:string};
const count=(v:number)=>Number.isSafeInteger(v)&&v>=0;
const valid=(p:CountRow)=>count(p.views)&&count(p.clicks);
const rate=(p:CountRow)=>p.views>0?p.clicks/p.views*100:null;
export function businessPriorities(report:AnalyticsReport):BusinessAction[]{
 // Use only the visible report window and active products. Counts are events, not users.
 const active=report.products.filter(p=>p.status==='active'&&valid(p)&&p.views>0);
 const seen=new Set<string>();
 const output:BusinessAction[]=[];
 for(const p of active){
  if(seen.has(p.id))continue;seen.add(p.id);
  const peers=active.filter(q=>q.id!==p.id&&q.category===p.category&&q.views>=20);
  const peerViews=peers.reduce((n,q)=>n+q.views,0),peerClicks=peers.reduce((n,q)=>n+q.clicks,0);
  const baseline=peers.length>=2&&peerViews>=100?peerClicks/peerViews*100:null;
  const r=rate(p)!;
  if(p.views>=30&&p.clicks>=5&&baseline!==null&&r>=baseline*1.25&&r-baseline>=2)
   output.push({kind:'promote',product:p,rate:r,baseline,reason:'Klik per 100 tampilan di atas pembanding kategori; layak diuji dalam rotasi yang ada.'});
  else if(p.views>=50&&p.clicks<=2)
   output.push({kind:'review',product:p,rate:r,baseline,reason:'Cukup banyak tampilan, sedikit klik. Periksa foto, deskripsi, harga dan tautan.'});
  else if(p.views<20&&p.clicks>=3)
   output.push({kind:'explore',product:p,rate:r,baseline:null,reason:'Sinyal awal dari sampel kecil. Tambah eksposur terbatas sebelum menarik kesimpulan.'});
 }
 const priority={review:0,promote:1,explore:2};
 return output.sort((a,b)=>priority[a.kind]-priority[b.kind]||
  (a.kind==='review'?b.product.views-a.product.views:b.product.clicks-a.product.clicks)||
  a.product.id.localeCompare(b.product.id)).slice(0,12);
}
export type CategoryOpportunity={name:string;views:number;clicks:number;rate:number;organic:boolean};
export function categoryOpportunities(report:AnalyticsReport):CategoryOpportunity[]{
 // Category totals may include inactive or deleted products; only use active rows present in the report.
 const groups=new Map<string,CountRow>();
 for(const p of report.products){
  if(p.status!=='active'||!valid(p)||!p.category.trim()||p.category==='Tanpa kategori')continue;
  const row=groups.get(p.category)??{views:0,clicks:0};
  row.views+=p.views;row.clicks+=p.clicks;groups.set(p.category,row);
 }
 return [...groups].filter(([,v])=>v.views>=50&&v.clicks>=5).map(([name,v])=>({name,...v,rate:rate(v)!,organic:report.source==='google'}))
  .sort((a,b)=>b.clicks-a.clicks||b.views-a.views||a.name.localeCompare(b.name)).slice(0,5);
}
export type CapacitySignal={level:'normal'|'watch'|'limit';label:string};
export function capacitySignal(bytes:number,soft:number,hard:number):CapacitySignal|null{
 if(!count(bytes)||!count(soft)||!count(hard)||soft<=0||hard<=soft)return null;
 return bytes>=hard?{level:'limit',label:'Batas referensi tercapai'}:bytes>=soft?{level:'watch',label:'Perlu perhatian'}:{level:'normal',label:'Di bawah ambang perhatian'};
}
