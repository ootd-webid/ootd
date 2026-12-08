import {calendarError,datePlus,effectiveSlots,isoDate,platformChannels,type Calendar,type Slot} from '../supabase/functions/ootd-social/calendar';
import {dailyContentBrief,type MetaEvidenceGroup,type SocialReport} from './social-intelligence';
export type AdaptiveProposal={index:number;before:Slot;after:Slot;samples:[number,number];means:[number,number];calendar:Calendar};
export type AdaptiveHistory={as_of:string;sync:{state:string;finished_at:string|null};groups:MetaEvidenceGroup[]};
export function adaptiveProposals(calendar:Calendar,date:string,today:string,report:SocialReport,history:AdaptiveHistory):AdaptiveProposal[]{
 if(!isoDate(date)||!isoDate(today)||date<datePlus(today,2)||calendarError(calendar))return [];
 const asOf=Date.parse(report.as_of),observed=Date.parse(history.as_of),sync=Date.parse(history.sync?.finished_at??'');
 const fresh=(t:number)=>Number.isFinite(t)&&Number.isFinite(asOf)&&t<=asOf+60000&&asOf-t<=86400000;
 if(!fresh(observed)||!fresh(sync)||!['ready','partial'].includes(history.sync?.state??''))return [];
 const brief=dailyContentBrief(report,[]);
 const rows=effectiveSlots(calendar,date),out:AdaptiveProposal[]=[];
 for(const [index,before] of rows.entries()){
  if(before.channel==='both'||!['text','photo','multi','reels'].includes(before.kind))continue;
  if(brief.channels.find(x=>x.channel===before.channel)?.action!=='review_history')continue;
  const hour=Number(before.time.slice(0,2));
  const groups=history.groups.filter(g=>g.channel===before.channel&&g.content_kind===before.kind&&Number.isInteger(g.hour)&&g.hour>=0&&g.hour<24&&Number.isSafeInteger(g.samples)&&g.samples>=5&&Number.isFinite(g.mean_interactions)&&g.mean_interactions>=0);
  if(new Set(groups.map(g=>g.hour)).size!==groups.length)continue;
  const baseline=groups.find(g=>g.hour===hour);
  if(!baseline||baseline.mean_interactions<=0)continue;
  const ranked=[...groups].sort((a,b)=>b.mean_interactions-a.mean_interactions||a.hour-b.hour);
  const best=ranked[0];
  if(ranked.length<2||!best||best.hour===hour||best.mean_interactions<=ranked[1].mean_interactions||best.mean_interactions-baseline.mean_interactions<1||best.mean_interactions<baseline.mean_interactions*1.2)continue;
  const after:Slot={...before,time:String(best.hour).padStart(2,'0')+':'+before.time.slice(3)};
  // Do not introduce same-channel time collisions even for different formats.
  if(rows.some((s,i)=>i!==index&&s.time===after.time&&platformChannels(s).includes(before.channel as 'facebook'|'instagram')))continue;
  const next:Calendar={...calendar,dates:{...calendar.dates,[date]:rows.map((s,i)=>i===index?after:s)}};
  if(calendarError(next))continue;
  out.push({index,before,after,samples:[baseline.samples,best.samples],means:[baseline.mean_interactions,best.mean_interactions],calendar:next});
 }
 return out;
}
