import type {AnalyticsProduct} from './studio-analytics';
export type DeliveryRow={platform:string;published:number;failed:number;uncertain:number;cancelled:number;pending:number};
export type Evidence={dimension:string;label:string;samples:number;avg_views:number|null;avg_interactions:number|null;interactions_per_100_views:number|null};
export const socialChannels=['facebook','instagram','threads'] as const;
export type SocialChannel=typeof socialChannels[number];
export type NativeMetric={key:string;covered:number;total:number|null};
export type NativeCoverage={channel:SocialChannel;eligible:number;observed:number;comparable:number;last_observed:string|null;metrics:NativeMetric[]};
export type SocialDay={channel:SocialChannel;day:string;published:number;failed:number;uncertain:number;views:number;clicks:number};
export type SocialTrendMetric='published'|'views'|'clicks';
export type SocialOverview={native:NativeCoverage[];daily:SocialDay[];sync:{meta:{state:string;checked_at:string|null}|null;threads:{state:string;checked_at:string|null}|null}};
export function socialTrend(rows:SocialDay[],metric:SocialTrendMetric,channel:SocialChannel|'all'){
 const days=new Map<string,number>();
 for(const row of rows){if(channel!=='all'&&row.channel!==channel)continue;days.set(row.day,(days.get(row.day)??0)+row[metric]);}
 return [...days].sort(([a],[b])=>a.localeCompare(b)).map(([day,value])=>({day,value}));
}
export type SocialReport={as_of:string;start_on:string;end_on:string;delivery:DeliveryRow[];formats:{platform:string;kind:string;published:number;failed:number;uncertain:number}[];referrals:{platform:string;views:number;product_views:number;clicks:number}[];threads_evidence:Evidence[];overview?:SocialOverview};
export function deliveryRate(row:DeliveryRow){const n=row.published+row.failed+row.uncertain;return n>0?row.published/n*100:null;}
export function eligibleEvidence(rows:Evidence[],dimension:string){return rows.filter(r=>r.dimension===dimension&&r.samples>=5&&r.avg_views!==null&&Number.isFinite(r.avg_views)).sort((a,b)=>b.avg_views!-a.avg_views!||b.samples-a.samples||a.label.localeCompare(b.label));}
export function productCandidates(products:AnalyticsProduct[]){return products.filter(p=>p.status==='active'&&p.views>=20&&p.clicks>=3).sort((a,b)=>b.clicks-a.clicks||b.views-a.views||a.id.localeCompare(b.id)).slice(0,5);}
