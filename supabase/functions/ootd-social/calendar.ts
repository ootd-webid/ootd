export type Channel='facebook'|'instagram'|'both';
export type Kind='auto'|'photo'|'multi'|'reels'|'text'|'stories';
export type Slot={time:string;channel:Channel;kind:Kind;photo_count:number;product_id:string|null};
export type Calendar={weekly:Record<string,Slot[]>;dates:Record<string,Slot[]>;cooldown:number};
export const dayNames=['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
export const kindNames:Record<Kind,string>={auto:'Otomatis',photo:'Foto tunggal',multi:'Multi-foto / Carousel',reels:'Reels',text:'Teks + link',stories:'Stories'};
export const channelNames:Record<Channel,string>={facebook:'Facebook',instagram:'Instagram',both:'Facebook + Instagram'};
export function kinds(channel:Channel):Kind[]{return ['auto','photo','multi','reels',...(channel==='facebook'?['text' as const]:channel==='instagram'?['stories' as const]:[])];}
export function isoDate(value:unknown):value is string{if(typeof value!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(value))return false;const d=new Date(value+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;}
export function weekday(date:string){return (new Date(date+'T00:00:00Z').getUTCDay()+6)%7+1;}
export function datePlus(date:string,n:number){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function todayWib(){return new Date(Date.now()+7*3600000).toISOString().slice(0,10);}
export function effectiveSlots(calendar:Calendar,date:string){return calendar.dates[date]??calendar.weekly[String(weekday(date))]??[];}
export function legacyCalendar(s:{days:number[];times:string[];platforms:string[]}):Calendar{
 const weekly:Record<string,Slot[]>={};for(let d=1;d<=7;d++)weekly[String(d)]=s.days.includes(d)?s.times.flatMap(time=>s.platforms.map(p=>({time,channel:p.startsWith('facebook_')?'facebook' as const:'instagram' as const,kind:p.endsWith('_reels')?'reels' as const:'photo' as const,photo_count:1,product_id:null}))):[];
 return {weekly,dates:{},cooldown:1};
}
export function slotError(slots:Slot[]):string|null{
 if(!Array.isArray(slots)||slots.length>20)return 'Maksimal 20 jadwal per hari.';
 const seen=new Set<string>();for(const s of slots){
  if(!s||typeof s!=='object'||typeof s.time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s.time)||!['facebook','instagram','both'].includes(s.channel)||!kinds(s.channel).includes(s.kind)||!Number.isInteger(s.photo_count)||s.photo_count<0||s.photo_count>10||(s.kind==='multi'&&s.photo_count===1)||!(s.product_id===null||typeof s.product_id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s.product_id)))return 'Periksa jam, platform, jenis konten dan produk.';
  for(const channel of s.channel==='both'?['facebook','instagram']:[s.channel]){
   const base=channel+'|'+s.time+'|',kind=['photo','multi'].includes(s.kind)?'feed':s.kind,key=base+kind;
   if(seen.has(key)||seen.has(base+'auto')||(s.kind==='auto'&&[...seen].some(k=>k.startsWith(base))))return 'Jadwal platform, jam dan tujuan konten bertabrakan.';seen.add(key);
  }
 }
 return null;
}
export function calendarError(value:unknown):string|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return 'Kalender tidak valid.';
 const c=value as Calendar;
 if(![1,3,7,14,30].includes(c.cooldown)||!c.weekly||typeof c.weekly!=='object'||Array.isArray(c.weekly)||!c.dates||typeof c.dates!=='object'||Array.isArray(c.dates))return 'Kalender tidak valid.';
 if(Object.keys(c.weekly).length!==7||Object.keys(c.weekly).some(d=>! /^[1-7]$/.test(d))||Object.keys(c.dates).length>90||Object.keys(c.dates).some(d=>!isoDate(d)))return 'Maksimal 90 tanggal khusus; periksa tanggal.';
 for(const rows of [...Object.values(c.weekly),...Object.values(c.dates)]){const error=slotError(rows);if(error)return error;}
 return null;
}

export type QueueMarker={id:string;slot:string;platform:string;state:'draft'|'skipped'|'deleted';content_kind?:Kind;product_name:string};
export function wibSlot(slot:string){return new Date(new Date(slot).getTime()+7*3600000).toISOString().slice(0,16);}
export function platformChannels(slot:Slot):('facebook'|'instagram')[]{return slot.channel==='both'?['facebook','instagram']:[slot.channel];}
export function draftMatches(q:QueueMarker,date:string,slot:Slot,channel:string){return wibSlot(q.slot)===date+'T'+slot.time&&q.platform.startsWith(channel+'_')&&(slot.kind==='auto'||(q.content_kind??(q.platform.endsWith('_reels')?'reels':'photo'))===slot.kind);}
export function daySummary(calendar:Calendar,date:string,queue:QueueMarker[]){
 const slots=effectiveSlots(calendar,date),channels=new Set(slots.flatMap(platformChannels));
 return {slots:slots.length,posts:slots.reduce((n,s)=>n+platformChannels(s).length,0),facebook:channels.has('facebook'),instagram:channels.has('instagram'),custom:Object.hasOwn(calendar.dates,date),ready:queue.filter(q=>q.state==='draft'&&wibSlot(q.slot).slice(0,10)===date).length};
}
