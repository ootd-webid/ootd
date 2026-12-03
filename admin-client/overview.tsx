import {useEffect,useState} from 'react';
import {request} from './automation';
import {type SocialDraft,publicationLabels} from './social-draft-editor';
import {todayWib} from '../supabase/functions/ootd-social/calendar';
import {requireAdmin} from './auth';

export type ProductShortcut={id?:string;mode?:'new'|'photo'|'price'};
type Recent={id:string;name:string;status:string;cover:string};
type Event={action:string;actor_email:string|null;created_at:string;product_name:string|null};
type Summary={live:number;draft:number;missing:number;stale:number;recent:Recent[];events:Event[]};
const status:Record<string,string>={active:'Tayang',draft:'Draf',hidden:'Tersembunyi',soldout:'Habis'};
const actions:Record<string,string>={create:'membuat produk',photo:'mengunggah foto',video:'mengunggah video'};
export const stalePriceDate=()=>new Date(Date.now()-30*86400000).toISOString();

export function Overview({open,content}:{content:(id?:string)=>void;open:(shortcut:ProductShortcut)=>void}){
 type ThreadItem={id:string;slot:string;product_name:string;topic:string;state:string};
 const [threads,setThreads]=useState<ThreadItem[]|null>();
 useEffect(()=>{let active=true;void request<{queue:ThreadItem[]}>('threads_status').then(({queue})=>{if(active)setThreads(queue.filter(item=>new Date(Date.parse(item.slot)+7*3600000).toISOString().slice(0,10)===todayWib()&&item.state!=='cancelled'));}).catch(()=>{if(active)setThreads(null);});return()=>{active=false;};},[]);
 const [agenda,setAgenda]=useState<SocialDraft[]|null>();
 useEffect(()=>{let active=true;void request<{queue:SocialDraft[]}>('queue_date',{date:todayWib()}).then(({queue})=>{if(active)setAgenda(queue.filter(q=>q.state==='draft'&&!q.archived_at).sort((a,b)=>a.slot.localeCompare(b.slot)));}).catch(()=>{if(active)setAgenda(null);});return()=>{active=false;};},[]);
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
   const rows=await Promise.all((recent.data??[]).map(async row=>{
    const photo=[...row.product_images].sort((a,b)=>a.position-b.position)[0];
    const file=photo?await client.storage.from('fashion-images').download(photo.url.replace(/-1080\.webp$/,'-360.webp')):null;
    let cover='';
    if(alive&&file?.data){cover=URL.createObjectURL(file.data);urls.push(cover);}
    return {id:row.id,name:row.name,status:row.status,cover};
   }));
   if(alive)setSummary({live:live.count??0,draft:draft.count??0,missing:missing.count??0,stale:stale.count??0,recent:rows,events:(events.data??[]) as unknown as Event[]});
  })().catch(()=>{if(alive)setFailed(true);});
  return()=>{alive=false;urls.forEach(url=>URL.revokeObjectURL(url));};
 },[attempt]);
 return <div className="overview">
  {failed?<p role="alert">Ringkasan gagal dimuat. <button className="btn alt" onClick={()=>{setFailed(false);retry(n=>n+1);}}>Coba lagi</button></p>:!summary?<p role="status">Memuat ringkasan…</p>:<>
   <div className="overview-grid studio-home">
    <section className="overview-card overview-review"><h2>Perlu tindakan</h2>
     {summary.missing===0&&summary.stale===0&&!agenda?.some(q=>q.publication?.state==='failed')&&<p>Semua produk siap.</p>}
     {summary.missing>0&&<button onClick={()=>open({mode:'photo'})}><span aria-hidden="true">▧</span>{summary.missing} produk belum punya foto <span aria-hidden="true">→</span></button>}
     {summary.stale>0&&<button onClick={()=>open({mode:'price'})}><span aria-hidden="true">◇</span>{summary.stale} harga perlu diperiksa <span aria-hidden="true">→</span></button>}
    {agenda?.filter(q=>q.publication?.state==='failed').map(q=><button key={q.id} onClick={()=>content(q.id)}>{q.platform.split('_')[0]} · Gagal terbit →</button>)}
    </section>
    <section className="overview-card studio-agenda"><h2>Jadwal hari ini</h2>{agenda===undefined?<p>Memuat jadwal…</p>:agenda===null?<button className="btn alt" onClick={()=>content()}>Periksa jadwal di Konten</button>:agenda.length===0?(!threads?.length&&threads!==undefined?<p>Belum ada draf Meta terjadwal hari ini.</p>:null):agenda.map(q=><button key={q.id} onClick={()=>content(q.id)}><time>{new Date(q.slot).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'})}</time><span>{q.platform.split('_')[0]} · {q.product_name}</span><small>{q.publication?publicationLabels[q.publication.state]:'Draf'}</small></button>)}{threads===null?<p>Jadwal Threads belum dapat dimuat.</p>:threads?.map(q=><button key={q.id} onClick={()=>content()}><time>{new Date(q.slot).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'})}</time><span>Threads · {q.topic||q.product_name}</span><small>{q.state==='published'?'Terbit':q.state==='failed'?'Gagal':q.state==='queued'?'Terjadwal':'Dalam proses'}</small></button>)}</section>

    <section className="overview-card overview-recent"><h2>Produk terbaru</h2>{summary.recent.length?<ul>{summary.recent.map(p=><li key={p.id}>
     {p.cover?<img src={p.cover} alt="" width="92" height="66"/>:<span className="overview-photo" aria-label="Tanpa foto">◇</span>}
     <div><strong>{p.name}</strong><span className={'catalog-status '+p.status}>{status[p.status]}</span></div><button className="btn alt" onClick={()=>open({id:p.id})}>Edit<span className="overview-sr"> {p.name}</span></button>
    </li>)}</ul>:<p>Belum ada produk.</p>}</section>

    <section className="overview-card"><h2>Aktivitas tim</h2>{summary.events.length?<ul className="overview-events">{summary.events.map((event,index)=><li key={index}><span><b title={event.actor_email??undefined}>{event.actor_email?.split('@')[0]??'Akun tidak tercatat'}</b> {actions[event.action]??event.action} {event.product_name??''}</span><time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString('id-ID',{dateStyle:'short',timeStyle:'short'})}</time></li>)}</ul>:<p>Belum ada aktivitas tercatat.</p>}</section>
   </div>
  </>}
 </div>;
}
