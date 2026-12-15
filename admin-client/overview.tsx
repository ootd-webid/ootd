import {useEffect,useState} from 'react';
import {pollReport} from './report-poll';
import {Icon} from './studio-icons';
import {Intelligence} from './intelligence';
import {StudioOperations} from './studio-operations';
import {requestSocial as request,stalePriceDate} from './studio-data';
export {stalePriceDate} from './studio-data';
import {type SocialDraft,publicationLabels} from './social-draft-editor';
import {todayWib} from '../supabase/functions/ootd-social/calendar';
import {requireAdmin} from './auth';

export type ProductShortcut={id?:string;mode?:'new'|'photo'|'price'};
type Recent={id:string;name:string;status:string;cover:string};
type Event={action:string;actor_email:string|null;created_at:string;product_name:string|null};
type Summary={live:number;draft:number;missing:number;stale:number;recent:Recent[];events:Event[]};
const status:Record<string,string>={active:'Tayang',draft:'Draf',hidden:'Tersembunyi',soldout:'Habis'};
const actions:Record<string,string>={create:'membuat produk',photo:'mengunggah foto',video:'mengunggah video',caption_generated:'membuat caption',copy_caption:'menyalin caption',update:'memperbarui produk',delete:'menghapus produk',restore:'memulihkan produk'};


export function Overview({open,content,analytics,calendar}:{analytics:()=>void;content:(id?:string)=>void;calendar:()=>void;open:(shortcut:ProductShortcut)=>void}){
 type ThreadItem={id:string;slot:string;product_name:string;topic:string;state:string};
 const [scheduleData,setScheduleData]=useState<{day:string;threads:ThreadItem[]|null;agenda:SocialDraft[]|null}|null>(null);
 const day=todayWib();
 useEffect(()=>{let active=true;const load=async()=>{
  const currentDay=todayWib();
  const [t,q]=await Promise.allSettled([request<{queue:ThreadItem[]}>('threads_status'),request<{queue:SocialDraft[]}>('queue_date',{date:currentDay})]);
  if(active)setScheduleData({day:currentDay,threads:t.status==='fulfilled'&&Array.isArray(t.value.queue)?t.value.queue.filter(item=>new Date(Date.parse(item.slot)+7*3600000).toISOString().slice(0,10)===currentDay&&item.state!=='cancelled'):null,agenda:q.status==='fulfilled'&&Array.isArray(q.value.queue)?q.value.queue.filter(item=>item.state==='draft'&&!item.archived_at).sort((a,b)=>a.slot.localeCompare(b.slot)):null});
 };const stop=pollReport(load);return()=>{active=false;stop();};},[]);
 const threads=scheduleData?.day===day?scheduleData.threads:undefined,agenda=scheduleData?.day===day?scheduleData.agenda:undefined;
 const [summary,setSummary]=useState<Summary>();
 const [failed,setFailed]=useState(false);
 const [attempt,retry]=useState(0);
 useEffect(()=>{
  let alive=true;
  const urls:string[]=[];
  void(async()=>{
   const client=await requireAdmin();
   const [live,draft,missing,stale,recent,events]=await Promise.all([
    client.from('products').select('id',{count:'exact',head:true}).is('deleted_at',null).eq('status','active'),
    client.from('products').select('id',{count:'exact',head:true}).is('deleted_at',null).eq('status','draft'),
    client.from('products').select('id,product_images()',{count:'exact',head:true}).is('deleted_at',null).is('product_images',null),
    client.from('products').select('id',{count:'exact',head:true}).is('deleted_at',null).eq('status','active').lte('first_published_at',stalePriceDate()).or('price_checked_at.is.null,price_checked_at.lt.'+stalePriceDate()),
    client.from('products').select('id,name,status,product_images(url,position)').is('deleted_at',null).order('created_at',{ascending:false}).order('id').limit(3),
    client.from('catalog_activity').select('action,actor_email,created_at,product_name').order('created_at',{ascending:false}).limit(4),
   ]);
   if([live,draft,missing,stale,recent,events].some(result=>result.error))throw Error('Ringkasan gagal dimuat.');
   // Publish operational counts immediately. A slow or unavailable thumbnail
   // must not delay or invalidate the dashboard's actual database results.
   const products=recent.data??[];
   const rows=products.map(row=>({id:row.id,name:row.name,status:row.status,cover:''}));
   if(!alive)return;
   setSummary({live:live.count??0,draft:draft.count??0,missing:missing.count??0,stale:stale.count??0,recent:rows,events:(events.data??[]) as unknown as Event[]});
   await Promise.allSettled(products.map(async row=>{
    const photo=[...row.product_images].sort((a,b)=>a.position-b.position)[0];
    if(!photo)return;
    const file=await client.storage.from('fashion-images').download(photo.url.replace(/-1080\.webp$/,'-360.webp'));
    if(!alive||!file.data)return;
    const cover=URL.createObjectURL(file.data);urls.push(cover);
    setSummary(previous=>previous?{...previous,recent:previous.recent.map(item=>item.id===row.id?{...item,cover}:item)}:previous);
   }));
  })().catch(()=>{if(alive)setFailed(true);});
  return()=>{alive=false;urls.forEach(url=>URL.revokeObjectURL(url));};
 },[attempt]);
 const needsReview=(agenda??[]).filter(q=>q.publication?.state==='failed'||q.publication?.state==='uncertain'||(!q.publication&&Date.parse(q.slot)<Date.now()-15*60000));
 const schedule=[
  ...(agenda??[]).map(q=>({id:q.id,slot:q.slot,title:q.product_name,channel:q.platform.split('_')[0],label:q.publication?publicationLabels[q.publication.state]:Date.parse(q.slot)<Date.now()-15*60000?'Lewat jadwal':'Terjadwal',state:q.publication?.state??(Date.parse(q.slot)<Date.now()-15*60000?'review':'queued')})),
  ...(threads??[]).map(q=>({id:undefined,slot:q.slot,title:q.topic||q.product_name,channel:'Threads',label:q.state==='published'?'Terbit':q.state==='failed'?'Gagal':q.state==='uncertain'?'Perlu verifikasi':q.state==='queued'?'Terjadwal':'Dalam proses',state:q.state})),
 ].sort((a,b)=>a.slot.localeCompare(b.slot));
 const finished=schedule.filter(item=>item.state==='published');
 const outstanding=schedule.filter(item=>item.state!=='published');
 const loadingSchedule=agenda===undefined||threads===undefined;
 const scheduleError=agenda===null||threads===null;
 const attention=!!summary&&(summary.missing>0||summary.stale>0||needsReview.length>0||outstanding.some(item=>item.state==='failed'||item.state==='uncertain'));
 const dateLabel=new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'full'}).format(new Date());
 function showSchedule(items:typeof schedule){
  return <ul className="studio-timeline">{items.map((item,index)=><li key={item.channel+item.slot+index}>
   <button type="button" onClick={()=>content(item.id)}>
    <time dateTime={item.slot}>{new Date(item.slot).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'})}</time>
    <span className="studio-timeline-copy"><small>{item.channel}</small><strong>{item.title}</strong></span>
    <small className="studio-state" data-state={item.state}>{item.label}</small>
   </button>
  </li>)}</ul>;
 }
 return <div className="overview studio-dashboard">
  {failed?<p className="studio-feedback" role="alert">Ringkasan gagal dimuat. <button className="btn alt" onClick={()=>{setFailed(false);retry(n=>n+1);}}>Coba lagi</button></p>:!summary?<p className="studio-feedback" role="status">Memuat ringkasan…</p>:<>
   <section className="studio-pulse" aria-labelledby="studio-pulse-title">
    <div className="studio-pulse-heading"><span className="studio-feature-icon"><Icon name={attention?'status':'home'}/></span><div>
     <p>{dateLabel} · WIB</p>
     <h2 id="studio-pulse-title">{attention?'Perlu perhatian':'Status Studio'}</h2>
    </div></div>
    <div className="studio-pulse-body">
     {!attention&&<p>{loadingSchedule?'Memeriksa antrean publikasi…':scheduleError?'Sebagian jadwal belum dapat diperiksa.':'Tidak ada tindakan mendesak.'}</p>}
     {summary.missing>0&&<button type="button" onClick={()=>open({mode:'photo'})}><Icon name="image"/>{summary.missing} produk belum punya foto <span aria-hidden="true">↗</span></button>}
     {summary.stale>0&&<button type="button" onClick={()=>open({mode:'price'})}><Icon name="refresh"/>{summary.stale} harga perlu diperiksa <span aria-hidden="true">↗</span></button>}
     {needsReview.length>0&&<button type="button" onClick={()=>content()}><Icon name="edit"/>{needsReview.length} draf perlu ditinjau <span aria-hidden="true">↗</span></button>}
     {outstanding.filter(item=>item.state==='failed'||item.state==='uncertain').map((item,index)=><button type="button" key={item.channel+item.slot+index} onClick={()=>content(item.id)}><Icon name="status"/>{item.channel} {item.state==='uncertain'?'perlu verifikasi':'gagal terbit'} <span aria-hidden="true">↗</span></button>)}
    </div>
   </section>
   <section className="studio-dashboard-stats" aria-label="Ringkasan operasional">
    <div><Icon name="hanger"/><strong>{summary.live.toLocaleString('id-ID')}</strong><span>Produk tayang</span></div>
    <div><Icon name="edit"/><strong>{summary.draft.toLocaleString('id-ID')}</strong><span>Draf produk</span></div>
    <div><Icon name="status"/><strong>{loadingSchedule||scheduleError?'—':finished.length}</strong><span>Konten sosial terbit hari ini</span></div>
   </section>
   <SystemPulse calendar={calendar}/>
   <StudioOperations day={day} mode="overview" calendar={calendar}/>
   <div className="studio-dashboard-columns">
    <section className="overview-card studio-agenda">
     <div className="studio-card-heading"><h2>Jadwal hari ini</h2><button type="button" className="btn alt" onClick={calendar}>Buka kalender</button></div>
     {loadingSchedule&&<p role="status">Memuat jadwal…</p>}
     {agenda===null&&<p>Jadwal Meta belum dapat dimuat.</p>}
     {threads===null&&<p>Jadwal Threads belum dapat dimuat.</p>}
     {outstanding.length>0?showSchedule(outstanding):!loadingSchedule&&!scheduleError&&<p>{finished.length?'Semua jadwal yang tercatat sudah terbit.':'Belum ada jadwal hari ini.'}</p>}
     {finished.length>0&&<details className="studio-finished"><summary>Sudah terbit <span>{finished.length}</span></summary>{showSchedule(finished)}</details>}
    </section>
    <section className="overview-card overview-recent">
     <div className="studio-card-heading"><h2>Produk terbaru</h2><button type="button" className="btn alt" onClick={()=>open({})}>Buka katalog</button></div>
     {summary.recent.length?<ul>{summary.recent.map(product=><li key={product.id}>
      <button type="button" className="studio-recent-link" onClick={()=>open({id:product.id})}>
       {product.cover?<img src={product.cover} alt="" width="56" height="56"/>:<span className="overview-photo"><Icon name="image"/></span>}
       <span><strong>{product.name}</strong><small className="studio-state" data-state={product.status==='active'?'published':product.status}>{status[product.status]??product.status}</small></span>
       <span className="studio-recent-arrow" aria-hidden="true">↗</span>
      </button>
     </li>)}</ul>:<p>Belum ada produk.</p>}
    </section>
   </div>
   <details className="overview-card studio-activity studio-finished"><summary>Aktivitas terbaru</summary>{summary.events.length?<ul className="overview-events">{summary.events.filter((event,index,rows)=>rows.findIndex(other=>other.action===event.action&&other.actor_email===event.actor_email&&other.product_name===event.product_name)===index).map((event,index)=><li key={index}><span><b title={event.actor_email??undefined}>{event.actor_email?.split('@')[0]??'Akun tidak tercatat'}</b> {actions[event.action]??'mengubah produk'} {event.product_name??''}</span><time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString('id-ID',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Jakarta'})}</time></li>)}</ul>:<p>Belum ada aktivitas tercatat.</p>}</details>
  </>}
  <Intelligence analytics={analytics} open={id=>open({id})} content={()=>content()}/>
 </div>;
}

type Pulse={
 at:string;bytes:number;ready:number;total:number;urgent:number;failed:number;
 unknown:number;retrying:number;waiting:number;reclaimable:number;late:string[];
 confirmed7?:number;eligible7?:number;cancelled7?:number;
};
function validPulse(input:unknown):input is Pulse{
 if(!input||typeof input!=='object')return false;
 const r=input as Record<string,unknown>;
 return typeof r.at==='string'&&Number.isFinite(Date.parse(r.at))&&
  ['bytes','ready','total','urgent','failed','unknown','retrying','waiting','reclaimable'].every(key=>{
   const n=r[key];return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
  })&&(['confirmed7','eligible7','cancelled7'].every(key=>r[key]===undefined)||
   ['confirmed7','eligible7','cancelled7'].every(key=>{const n=r[key];return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;})&&Number(r.confirmed7)<=Number(r.eligible7))&&Array.isArray(r.late)&&r.late.every(x=>typeof x==='string');
}
const mb=(bytes:number)=>(bytes/1e6).toLocaleString('id-ID',{maximumFractionDigits:1})+' MB';
function SystemPulse({calendar}:{calendar:()=>void}){
 const [report,setReport]=useState<Pulse|null>(null);
 const [error,setError]=useState(false);
 const [version,reload]=useState(0);
 useEffect(()=>{
  let alive=true;
  const stop=pollReport(async()=>{
   try{
    const client=await requireAdmin();
    const {data,error}=await client.rpc('ootd_studio_system_pulse');
    if(error||!validPulse(data))throw Error();
    if(alive){setReport(data);setError(false);}
   }catch{if(alive){setReport(null);setError(true);}}
  },300000);
  return()=>{alive=false;stop();};
 },[version]);
 if(!report)return error?<p className="studio-feedback" role="status">Status sistem belum tersedia. <button className="btn alt" onClick={()=>{setError(false);reload(v=>v+1);}}>Coba lagi</button></p>:null;
 const r=report,stale=Date.now()-Date.parse(r.at)>30*60000;
 const pressure=r.bytes>=750000000;
 const eligible=r.eligible7??0, confirmed=r.confirmed7??0;
 const measured=r.eligible7!==undefined;
 const belowTarget=measured&&eligible>0&&confirmed*100<eligible*99;
 const issue=stale||pressure||r.urgent||r.failed||r.unknown||r.late.length||belowTarget;
 return <section className="panel studio-operations" aria-label="Kesehatan sistem">
  <div className="studio-card-heading"><h2>Kesehatan sistem</h2>
   <span className="studio-state" data-state={issue?'failed':'published'}>{stale?'Data terlambat':issue?'Perlu perhatian':'Normal'}</span>
  </div>
  <div className="ops-totals">
   <div><small>Storage</small><strong>{(r.bytes/1e9).toLocaleString('id-ID',{style:'percent',maximumFractionDigits:1})}</strong><small>{mb(r.bytes)} dari 1 GB</small></div>
   <div><small>Media siap</small><strong>{r.ready}/{r.total}</strong><small>72 jam ke depan</small></div>
   <div><small>Terbit terkonfirmasi</small><strong>{!measured||eligible===0?'—':(confirmed/eligible).toLocaleString('id-ID',{style:'percent',maximumFractionDigits:1})}</strong><small>{measured?`${confirmed}/${eligible} · 7 hari · Target 99%`:'Menunggu data 7 hari'}</small></div>
  </div>
  {pressure&&<div role="status"><strong>{r.bytes>=900000000?'Ruang hampir habis':'Pemakaian mencapai 75% atau lebih'}</strong> · Periksa arsip Drive sebelum mengunggah video besar.</div>}
  {r.urgent>0&&<div role="status">{r.urgent} media belum siap untuk 12 jam ke depan.</div>}
  {r.late.length>0&&<div role="status">Jadwal sistem terlambat · {r.late.join(', ')}</div>}
  {belowTarget&&<div role="status">Target publikasi 99% belum tercapai · {eligible-confirmed} jadwal belum terkonfirmasi.</div>}
  {r.failed>0&&<div role="status">{r.failed} kiriman gagal dalam 72 jam terakhir.</div>}
  {r.unknown>0&&<div>{r.unknown} kiriman belum terkonfirmasi dalam 72 jam terakhir. Cek di platform sebelum mengirim ulang.</div>}
  {(r.unknown+r.failed+r.urgent)>0&&<button type="button" className="btn alt" onClick={calendar}>Tinjau kalender</button>}
  <details className="studio-finished"><summary>Arsip dan pemulihan</summary>
   <p>Cache sosial yang sudah tidak dipakai · {r.waiting} file menunggu verifikasi Drive. {mb(r.reclaimable)} lolos pemeriksaan arsip untuk pembersihan.</p>
   <p>{r.retrying} kiriman Meta menunggu percobaan ulang. Status 72 jam mencakup Facebook, Instagram, Threads dan Story.</p>
   {measured&&<p>Rasio 7 hari mencakup Facebook, Instagram, Threads, Story, Journal dan Pinterest. Jadwal yang dibatalkan ({r.cancelled7}) dan jadwal dalam 15 menit terakhir tidak dihitung. Status terbit terkonfirmasi bukan ukuran ketepatan waktu.</p>}
  </details>
  <small>Diperiksa {new Date(r.at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short'})} WIB · Setiap 15 menit</small>
 </section>;
}
