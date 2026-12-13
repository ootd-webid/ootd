export type RotationRow={id:string;platform:string;slot:string;product_id?:string|null;product_name:string;state:string;archived_at?:string|null;content_kind?:string;publication?:{state:string;remote_id:string|null;published_at:string|null}|null};
export type RotationItem={channel:'facebook'|'instagram';id:string;name:string;confirmed:number;planned:number;lastConfirmed:string|null};
const channelOf=(platform:string)=>platform.startsWith('facebook_')?'facebook':platform.startsWith('instagram_')?'instagram':null;
export function rotationEvidence(rows:RotationRow[],now:number):RotationItem[]{
 if(!Number.isFinite(now))return [];
 const seen=new Set<string>(),receipts=new Set<string>(),out=new Map<string,RotationItem>();
 for(const row of rows){
  const channel=channelOf(row.platform),id=row.product_id,slot=Date.parse(row.slot);
  if(!channel||!id||!row.id||seen.has(row.id)||!Number.isFinite(slot)||row.platform.endsWith('_stories'))continue;
  seen.add(row.id);
  const p=row.publication,at=Date.parse(p?.published_at??'');
  const receipt=channel+'|'+p?.remote_id;
  const confirmed=p?.state==='published'&&!!p.remote_id&&Number.isFinite(at)&&at>=now-14*86400000&&at<=now&&!receipts.has(receipt);
  // Only future, non-archived drafts without terminal or ambiguous outcomes are planned.
  const planned=row.state==='draft'&&!row.archived_at&&slot>now&&slot<=now+7*86400000&&(!p||['queued','preparing','retry'].includes(p.state));
  if(!confirmed&&!planned)continue;
  const key=channel+'|'+id,item=out.get(key)??{channel,id,name:row.product_name,confirmed:0,planned:0,lastConfirmed:null};
  if(confirmed){receipts.add(receipt);item.confirmed++;if(!item.lastConfirmed||at>Date.parse(item.lastConfirmed))item.lastConfirmed=p!.published_at;}
  if(planned)item.planned++;
  out.set(key,item);
 }
 return [...out.values()].sort((a,b)=>(b.confirmed+b.planned)-(a.confirmed+a.planned)||a.channel.localeCompare(b.channel)||a.id.localeCompare(b.id));
}
export function repetitionCandidates(rows:RotationRow[],now:number){
 // Review signals, never proof of fatigue. Intentional FB/IG mirrors are separate.
 return rotationEvidence(rows,now).filter(r=>r.planned>=2||r.confirmed+r.planned>=3).slice(0,12);
}
