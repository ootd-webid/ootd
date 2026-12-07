import type {AnalyticsProduct} from './studio-analytics';
export type DeliveryRow={platform:string;published:number;failed:number;uncertain:number;cancelled:number;pending:number};
export type Evidence={dimension:string;label:string;samples:number;avg_views:number|null;avg_interactions:number|null;interactions_per_100_views:number|null};
export type SocialReport={as_of:string;start_on:string;end_on:string;delivery:DeliveryRow[];formats:{platform:string;kind:string;published:number;failed:number;uncertain:number}[];referrals:{platform:string;views:number;product_views:number;clicks:number}[];threads_evidence:Evidence[]};
export function deliveryRate(row:DeliveryRow){const n=row.published+row.failed+row.uncertain;return n>0?row.published/n*100:null;}
export function eligibleEvidence(rows:Evidence[],dimension:string){return rows.filter(r=>r.dimension===dimension&&r.samples>=5&&r.avg_views!==null&&Number.isFinite(r.avg_views)).sort((a,b)=>b.avg_views!-a.avg_views!||b.samples-a.samples||a.label.localeCompare(b.label));}
export function productCandidates(products:AnalyticsProduct[]){return products.filter(p=>p.status==='active'&&p.views>=20&&p.clicks>=3).sort((a,b)=>b.clicks-a.clicks||b.views-a.views||a.id.localeCompare(b.id)).slice(0,5);}
