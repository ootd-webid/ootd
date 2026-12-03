export type InsightGroup={dimension:'style'|'hour'|'topic';label:string;samples:number;avg_views:number;avg_interactions:number;interactions_per_100_views:number|null};
export function eligibleInsightEvidence(input:unknown):InsightGroup[]{
 if(!Array.isArray(input))return [];
 return input.filter((v):v is InsightGroup=>v&&typeof v==='object'&&['style','hour','topic'].includes(v.dimension)&&typeof v.label==='string'&&v.label.length<=50&&Number.isSafeInteger(v.samples)&&v.samples>=5&&Number.isFinite(v.avg_views)&&v.avg_views>=0&&Number.isFinite(v.avg_interactions)&&v.avg_interactions>=0&&(v.interactions_per_100_views===null||Number.isFinite(v.interactions_per_100_views)&&v.interactions_per_100_views>=0)).slice(0,30);
}
