export const insightNames=['views','likes','replies','reposts','quotes','shares'] as const;
export type InsightName=typeof insightNames[number];
export type Insights=Record<InsightName,number|null>;
export type InsightGroup={dimension:'style'|'hour'|'topic'|'style_format';label:string;samples:number;avg_views:number;avg_interactions:number;median_views?:number;median_interactions?:number;max_views?:number;interactions_per_100_views:number|null};
export function parseThreadInsights(payload:unknown):Insights{
 const result=Object.fromEntries(insightNames.map(n=>[n,null])) as Insights;
 if(!payload||typeof payload!=='object'||!Array.isArray((payload as {data?:unknown}).data))throw Error('threads_insights_invalid');
 const rows=(payload as {data:unknown[]}).data;
 for(const entry of rows){
  if(!entry||typeof entry!=='object')continue;
  const row=entry as {name?:unknown;period?:unknown;values?:{value?:unknown}[];total_value?:{value?:unknown}};
  if(!insightNames.includes(row.name as InsightName)||row.period!=='lifetime')continue;
  const n=row.name as InsightName,value=row.values?.length===1?row.values[0]?.value:row.total_value?.value;
  if(typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=999999999999999)result[n]=value;
 }
 if(insightNames.every(n=>result[n]===null))throw Error('threads_insights_empty');
 return result;
}
export function eligibleInsightEvidence(input:unknown):InsightGroup[]{
 if(!Array.isArray(input))return [];
 return input.filter((v):v is InsightGroup=>v&&typeof v==='object'&&['style','hour','topic'].includes(v.dimension)&&typeof v.label==='string'&&v.label.length<=50&&Number.isSafeInteger(v.samples)&&v.samples>=5&&Number.isFinite(v.avg_views)&&v.avg_views>=0&&Number.isFinite(v.avg_interactions)&&v.avg_interactions>=0&&(v.interactions_per_100_views===null||Number.isFinite(v.interactions_per_100_views)&&v.interactions_per_100_views>=0)).slice(0,30);
}
