export type InsightGroup={dimension:'style'|'hour'|'topic';label:string;samples:number;avg_views:number;avg_interactions:number;interactions_per_100_views:number|null};
export function eligibleInsightEvidence(input:unknown):InsightGroup[]{
 if(!Array.isArray(input))return [];
 return input.filter((v):v is InsightGroup=>v&&typeof v==='object'&&['style','hour','topic'].includes(v.dimension)&&typeof v.label==='string'&&v.label.length<=50&&Number.isSafeInteger(v.samples)&&v.samples>=5&&Number.isFinite(v.avg_views)&&v.avg_views>=0&&Number.isFinite(v.avg_interactions)&&v.avg_interactions>=0&&(v.interactions_per_100_views===null||Number.isFinite(v.interactions_per_100_views)&&v.interactions_per_100_views>=0)).slice(0,30);
}

export type MatchedInsightGroup={dimension:'style_format';label:string;samples:number;median_views:number;median_interactions:number};
const styles=new Set(['conversation','education','interaction','soft','direct']);
export function matchedInsightEvidence(input:unknown,style:unknown,commercial:boolean):MatchedInsightGroup[]{
 if(!Array.isArray(input)||typeof style!=='string'||!styles.has(style)||commercial!==['soft','direct'].includes(style))return [];
 const label=style+':'+(commercial?'photo':'text');
 const candidates=input.filter(v=>v&&typeof v==='object'&&v.dimension==='style_format'&&v.label===label);
 if(candidates.length!==1)return [];
 const g=candidates[0];
 if(!Number.isSafeInteger(g.samples)||g.samples<5||!Number.isFinite(g.median_views)||g.median_views<0||!Number.isFinite(g.median_interactions)||g.median_interactions<0)return [];
 return [{dimension:'style_format',label,samples:g.samples,median_views:g.median_views,median_interactions:g.median_interactions}];
}
