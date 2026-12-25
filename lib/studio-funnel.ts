export const funnelChannels=['facebook','instagram','threads','journal'] as const;
export const funnelStages=['tofu','mofu','bofu'] as const;
export type FunnelChannel=typeof funnelChannels[number];
export type FunnelStage=typeof funnelStages[number];
export type FunnelMix=Record<FunnelStage,number>;
export type FunnelTarget=FunnelMix&{channel:FunnelChannel;revision:number;updated_at:string};
export type FunnelRow={channel:FunnelChannel;stage:FunnelStage;planned:number;confirmed_slots:number;future_slots:number};
export type FunnelReport={as_of:string;start_on:string;end_on:string;targets:FunnelTarget[];stages:FunnelRow[];upcoming:Pick<FunnelRow,'channel'|'stage'|'planned'>[];refresh:{kind:string;state:string;media_state:string;total:number}[]};
export const funnelLabels:Record<FunnelStage,string>={tofu:'TOFU · Kenali',mofu:'MOFU · Pertimbangkan',bofu:'BOFU · Aksi'};
export const funnelChannelLabels:Record<FunnelChannel,string>={facebook:'Facebook',instagram:'Instagram',threads:'Threads',journal:'Journal'};
export function targetProblem(channel:FunnelChannel,mix:FunnelMix){
 if(!funnelStages.every(s=>Number.isInteger(mix[s])&&mix[s]>=0&&mix[s]<=100))return 'Gunakan persentase bulat 0–100.';
 if(mix.mofu<10)return 'MOFU minimal 10% agar slot produk selalu memiliki pilihan yang aman.';
 if(channel==='journal'&&mix.bofu!==0)return 'Journal tidak memakai BOFU.';
 if(mix.tofu+mix.mofu+mix.bofu!==100)return 'Total ketiga tahap harus 100%.';
 return '';
}
export function mixFor(rows:Pick<FunnelRow,'channel'|'stage'|'planned'>[],channel:FunnelChannel):FunnelMix{
 const out:FunnelMix={tofu:0,mofu:0,bofu:0};
 for(const row of rows)if(row.channel===channel)out[row.stage]+=row.planned;
 return out;
}
export function mixShare(mix:FunnelMix,stage:FunnelStage){const total=mix.tofu+mix.mofu+mix.bofu;return total?mix[stage]/total*100:null;}
export function isFunnelReport(value:unknown,start:string,end:string):value is FunnelReport{
 if(!value||typeof value!=='object')return false;
 const r=value as FunnelReport;
 const count=(n:number)=>Number.isSafeInteger(n)&&n>=0;
 const row=(x:Pick<FunnelRow,'channel'|'stage'|'planned'>)=>!!x&&funnelChannels.includes(x.channel)&&funnelStages.includes(x.stage)&&count(x.planned);
 return r.start_on===start&&r.end_on===end&&typeof r.as_of==='string'&&Number.isFinite(Date.parse(r.as_of))&&
 Array.isArray(r.targets)&&r.targets.length===4&&new Set(r.targets.map(x=>x.channel)).size===4&&r.targets.every(x=>funnelChannels.includes(x.channel)&&count(x.revision)&&x.revision>0&&!targetProblem(x.channel,x))&&
 Array.isArray(r.stages)&&r.stages.every(x=>row(x)&&count(x.confirmed_slots)&&count(x.future_slots)&&x.confirmed_slots+x.future_slots<=x.planned)&&
 Array.isArray(r.upcoming)&&r.upcoming.every(row)&&Array.isArray(r.refresh)&&r.refresh.every(x=>!!x&&['commercial','threads','editorial','journal'].includes(x.kind)&&['queued','generating','candidate','applied','failed','cancelled'].includes(x.state)&&['queued','working','ready','failed'].includes(x.media_state)&&count(x.total));
}
