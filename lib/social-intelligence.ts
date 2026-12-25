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

export type MetaEvidenceGroup={channel:string;content_kind:string;hour:number;samples:number;mean_interactions:number};
export type MetaExperiment={channel:'facebook'|'instagram';dimension:'hour'|'format';context:string;best:MetaEvidenceGroup;comparison:MetaEvidenceGroup};
/** Compare only equal-age groups from the same platform and hold format or hour fixed. */
export function metaExperiments(groups:MetaEvidenceGroup[]):MetaExperiment[]{
 const valid=groups.filter(g=>(g.channel==='facebook'||g.channel==='instagram')&&typeof g.content_kind==='string'&&g.content_kind.length>0&&g.content_kind!=='unknown'&&Number.isInteger(g.hour)&&g.hour>=0&&g.hour<24&&Number.isSafeInteger(g.samples)&&g.samples>=5&&Number.isFinite(g.mean_interactions)&&g.mean_interactions>=0);
 const output:MetaExperiment[]=[];
 for(const channel of ['facebook','instagram'] as const){
  for(const dimension of ['hour','format'] as const){
   const buckets=new Map<string,MetaEvidenceGroup[]>();
   for(const g of valid.filter(x=>x.channel===channel)){
    const context=dimension==='hour'?g.content_kind:String(g.hour);
    const list=buckets.get(context)??[];list.push(g);buckets.set(context,list);
   }
   for(const [context,list] of buckets){
    const keys=list.map(g=>dimension==='hour'?String(g.hour):g.content_kind);
    if(new Set(keys).size!==keys.length||list.length<2)continue;
    const ranked=[...list].sort((a,b)=>b.mean_interactions-a.mean_interactions||b.samples-a.samples||a.hour-b.hour||a.content_kind.localeCompare(b.content_kind));
    if(ranked[0].mean_interactions<=ranked[1].mean_interactions)continue;
    output.push({channel,dimension,context,best:ranked[0],comparison:ranked[1]});
   }
  }
 }
 return output.sort((a,b)=>a.channel.localeCompare(b.channel)||a.dimension.localeCompare(b.dimension)||a.context.localeCompare(b.context));
}
export type DeliveryAlert={channel:SocialChannel;recent:number;previous:number;recentCount:number;previousCount:number};
/** Compare two complete seven-day WIB windows, never today's partial data. */
export function deliveryAlerts(report:SocialReport):DeliveryAlert[]{
 const date=new Date(report.as_of);if(!Number.isFinite(date.getTime()))return [];
 const today=new Date(date.getTime()+7*3600000).toISOString().slice(0,10);
 const last=report.end_on<today?report.end_on:new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10);
 const end=Date.parse(last+'T00:00:00Z');if(!Number.isFinite(end))return [];
 const days=Array.from({length:14},(_,i)=>new Date(end-(13-i)*86400000).toISOString().slice(0,10));
 if(days[0]<report.start_on)return [];
 const alerts:DeliveryAlert[]=[];
 for(const channel of socialChannels){
  const rows=report.overview?.daily.filter(r=>r.channel===channel&&days.includes(r.day))??[];
  if(rows.length!==14||new Set(rows.map(r=>r.day)).size!==14||rows.some(r=>[r.published,r.failed,r.uncertain].some(n=>!Number.isSafeInteger(n)||n<0)))continue;
  const rate=(window:string[])=>{const a=rows.filter(r=>window.includes(r.day));const published=a.reduce((n,r)=>n+r.published,0),count=a.reduce((n,r)=>n+r.published+r.failed+r.uncertain,0);return {rate:count?published/count*100:0,count};};
  const previous=rate(days.slice(0,7)),recent=rate(days.slice(7));
  if(previous.count>=5&&recent.count>=5&&previous.rate-recent.rate>=10)alerts.push({channel,recent:recent.rate,previous:previous.rate,recentCount:recent.count,previousCount:previous.count});
 }
 return alerts;
}

export type ProductOpportunity={product:AnalyticsProduct;clicksPer100Views:number;action:'test'|'review'};
/** Website event counts, not unique people, purchases, or post attribution. */
export function productOpportunities(products:AnalyticsProduct[]):ProductOpportunity[]{
 const valid=products.filter(p=>p.status==='active'&&Number.isSafeInteger(p.views)&&p.views>=20&&Number.isSafeInteger(p.clicks)&&p.clicks>=0);
 const to=(product:AnalyticsProduct,action:ProductOpportunity['action']):ProductOpportunity=>({product,action,clicksPer100Views:product.clicks/product.views*100});
 const tests=valid.filter(p=>p.clicks>=3).sort((a,b)=>b.clicks-a.clicks||b.views-a.views||a.id.localeCompare(b.id)).slice(0,5).map(p=>to(p,'test'));
 const reviews=valid.filter(p=>p.views>=50&&p.clicks<=2).sort((a,b)=>b.views-a.views||a.clicks-b.clicks||a.id.localeCompare(b.id)).slice(0,5).map(p=>to(p,'review'));
 return [...tests,...reviews];
}

export type ChannelBrief={channel:SocialChannel;action:'reconcile'|'delivery'|'collect'|'experiment'|'review_history';coverage:NativeCoverage|null;alert?:DeliveryAlert;evidence?:{dimension:'hour'|'style'|'topic';best:Evidence;comparison:Evidence}};
export type ContentBrief={channels:ChannelBrief[];productTest:AnalyticsProduct|null;productReview:AnalyticsProduct|null};
/** Read-only briefing from the selected report. Never schedules, publishes, or predicts sales. */
export function dailyContentBrief(report:SocialReport,products:AnalyticsProduct[]):ContentBrief{
 const alerts=deliveryAlerts(report),opportunities=productOpportunities(products);
 const asOf=Date.parse(report.as_of);
 const channels=socialChannels.map((channel):ChannelBrief=>{
  const coverage=report.overview?.native.find(n=>n.channel===channel)??null;
  const receipt=report.delivery.find(d=>d.platform===channel);
  const alert=alerts.find(a=>a.channel===channel);
  if(receipt&&receipt.uncertain>0)return {channel,action:'reconcile',coverage};
  if(alert)return {channel,action:'delivery',coverage,alert};
  const sync=channel==='threads'?report.overview?.sync.threads:report.overview?.sync.meta;
  const observed=Date.parse(coverage?.last_observed??''),checked=Date.parse(sync?.checked_at??'');
  const fresh=(t:number)=>Number.isFinite(asOf)&&Number.isFinite(t)&&t<=asOf&&asOf-t<=24*3600000;
  if(!coverage||coverage.observed<1||coverage.comparable<5||!fresh(observed)||!fresh(checked)||!['ready','partial'].includes(sync?.state??''))return {channel,action:'collect',coverage};
  if(channel==='threads'){
   for(const dimension of ['style','hour','topic'] as const){
    const ranked=eligibleEvidence(report.threads_evidence,dimension).filter(e=>Number.isSafeInteger(e.samples)&&e.avg_views!>=0&&e.label.trim().length>0);
    if(ranked.length<2||new Set(ranked.map(e=>e.label)).size!==ranked.length||ranked[0].avg_views!<=ranked[1].avg_views!)continue;
    return {channel,action:'experiment',coverage,evidence:{dimension,best:ranked[0],comparison:ranked[1]}};
   }
  }
  return {channel,action:'review_history',coverage};
 });
 return {channels,productTest:opportunities.find(x=>x.action==='test')?.product??null,productReview:opportunities.find(x=>x.action==='review')?.product??null};
}
