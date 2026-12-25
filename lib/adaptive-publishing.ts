import {calendarError,datePlus,effectiveSlots,isoDate,platformChannels,weekday,wibSlot,type Calendar,type Slot} from '../supabase/functions/ootd-social/calendar';

export type HourGroup={channel:string;content_kind:string;weekday:number;hour:number;samples:number;mean_interactions:number};
export type PostingEvidence={groups:HourGroup[];meta_fresh:boolean;threads_fresh:boolean};
export type AdaptiveProposal={index:number;before:Slot;after:Slot;baseline:HourGroup;best:HourGroup;calendar:Calendar};

export function compareHours(groups:HourGroup[],channel:string,kind:string,date:string,time:string){
 const day=weekday(date),hour=Number(time.slice(0,2));
 const comparable=groups.filter(g=>g.channel===channel&&g.content_kind===kind&&g.weekday===day&&
  Number.isInteger(g.hour)&&g.hour>=0&&g.hour<24&&Number.isSafeInteger(g.samples)&&g.samples>=3&&
  Number.isFinite(g.mean_interactions)&&g.mean_interactions>=0);
 if(new Set(comparable.map(g=>g.hour)).size!==comparable.length)return null;
 const baseline=comparable.find(g=>g.hour===hour);
 const [best,next]=[...comparable].sort((a,b)=>b.mean_interactions-a.mean_interactions);
 if(!baseline||!best||!next||best.hour===hour||best.mean_interactions===next.mean_interactions||
  best.mean_interactions-baseline.mean_interactions<1||best.mean_interactions<baseline.mean_interactions*1.2)return null;
 return {baseline,best,time:String(best.hour).padStart(2,'0')+time.slice(2)};
}

export type OccupiedSlot={slot:string;platform:string};
export function hasOccupiedSlot(rows:OccupiedSlot[],date:string,channel:string,times:string[]){
 return rows.some(r=>r.platform.startsWith(channel+'_')&&Number.isFinite(Date.parse(r.slot))&&times.some(time=>wibSlot(r.slot)===date+'T'+time));
}
export function adaptiveProposals(calendar:Calendar,date:string,today:string,evidence:PostingEvidence,occupied:OccupiedSlot[]=[]):AdaptiveProposal[]{
 if(!isoDate(date)||!isoDate(today)||date<datePlus(today,2)||calendarError(calendar)||!evidence.meta_fresh)return [];
 const rows=effectiveSlots(calendar,date),out:AdaptiveProposal[]=[];
 for(const [index,before] of rows.entries()){
  if(before.channel==='both'||!['text','photo','multi','reels'].includes(before.kind))continue;
  const result=compareHours(evidence.groups,before.channel,before.kind,date,before.time);
  if(!result)continue;
  const after={...before,time:result.time};
  if(hasOccupiedSlot(occupied,date,before.channel,[before.time,after.time]))continue;
  if(rows.some((s,i)=>i!==index&&s.time===after.time&&platformChannels(s).includes(before.channel as 'facebook'|'instagram')))continue;
  const next:Calendar={...calendar,dates:{...calendar.dates,[date]:rows.map((s,i)=>i===index?after:s)}};
  if(!calendarError(next))out.push({index,before,after,baseline:result.baseline,best:result.best,calendar:next});
 }
 return out;
}
