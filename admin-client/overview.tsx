import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';

export type ProductShortcut={id?:string;mode?:'new'|'photo'|'price'};
type Recent={id:string;name:string;status:string;cover:string};
type Event={action:string;actor_email:string|null;created_at:string;products:{name:string}|null};
type Summary={live:number;draft:number;outfits:number;missing:number;stale:number;recent:Recent[];events:Event[]};
const status:Record<string,string>={active:'Tayang',draft:'Draf',hidden:'Tersembunyi',soldout:'Habis'};
const actions:Record<string,string>={create:'membuat produk',photo:'mengunggah foto',video:'mengunggah video'};
export const stalePriceDate=()=>new Date(Date.now()-14*86400000).toISOString();

export function Overview({open}:{open:(shortcut:ProductShortcut)=>void}){
 const [summary,setSummary]=useState<Summary>();
 const [failed,setFailed]=useState(false);
 const [attempt,retry]=useState(0);
 useEffect(()=>{
  let alive=true;
  const urls:string[]=[];
  void(async()=>{
   const client=await requireAdmin();
   const [live,draft,outfits,missing,stale,recent,events]=await Promise.all([
    client.from('products').select('id',{count:'exact',head:true}).is('deleted_at',null).eq('status','active'),
    client.from('products').select('id',{count:'exact',head:true}).is('deleted_at',null).eq('status','draft'),
    client.from('outfit_sets').select('id',{count:'exact',head:true}).eq('status','active'),
    client.from('products').select('id,product_images()',{count:'exact',head:true}).is('deleted_at',null).is('product_images',null),
    client.from('products').select('id',{count:'exact',head:true}).is('deleted_at',null).eq('status','active').or('price_checked_at.is.null,price_checked_at.lt.'+stalePriceDate()),
    client.from('products').select('id,name,status,product_images(url,position)').is('deleted_at',null).order('created_at',{ascending:false}).order('id').limit(3),
    client.from('catalog_activity').select('action,actor_email,created_at,products(name)').order('created_at',{ascending:false}).limit(4),
   ]);
   if([live,draft,outfits,missing,stale,recent,events].some(result=>result.error))throw Error('Ringkasan gagal dimuat.');
   const rows=await Promise.all((recent.data??[]).map(async row=>{
    const photo=[...row.product_images].sort((a,b)=>a.position-b.position)[0];
    const file=photo?await client.storage.from('fashion-images').download(photo.url.replace(/-1080\.webp$/,'-360.webp')):null;
    let cover='';
    if(alive&&file?.data){cover=URL.createObjectURL(file.data);urls.push(cover);}
    return {id:row.id,name:row.name,status:row.status,cover};
   }));
   if(alive)setSummary({live:live.count??0,draft:draft.count??0,outfits:outfits.count??0,missing:missing.count??0,stale:stale.count??0,recent:rows,events:(events.data??[]) as unknown as Event[]});
  })().catch(()=>{if(alive)setFailed(true);});
  return()=>{alive=false;urls.forEach(url=>URL.revokeObjectURL(url));};
 },[attempt]);
 return <div className="overview">
  <div className="overview-intro"><p>Kelola etalase dan lihat aktivitas katalog.</p><button className="btn" onClick={()=>open({mode:'new'})}>＋ Tambah produk</button></div>
  {failed?<p role="alert">Ringkasan gagal dimuat. <button className="btn alt" onClick={()=>{setFailed(false);retry(n=>n+1);}}>Coba lagi</button></p>:!summary?<p role="status">Memuat ringkasan…</p>:<>
   <div className="overview-stats">{[['Produk tayang',summary.live],['Draf produk',summary.draft],['Outfit set tayang',summary.outfits]].map(([label,count])=><section key={label}><h2>{label}</h2><strong>{Number(count).toLocaleString('id-ID')}</strong></section>)}</div>
   <div className="overview-grid">
    <section className="overview-card overview-recent"><h2>Produk terbaru</h2>{summary.recent.length?<ul>{summary.recent.map(p=><li key={p.id}>
     {p.cover?<img src={p.cover} alt="" width="92" height="66"/>:<span className="overview-photo" aria-label="Tanpa foto">◇</span>}
     <div><strong>{p.name}</strong><span className={'catalog-status '+p.status}>{status[p.status]}</span></div><button className="btn alt" onClick={()=>open({id:p.id})}>Edit<span className="overview-sr"> {p.name}</span></button>
    </li>)}</ul>:<p>Belum ada produk.</p>}</section>
    <section className="overview-card overview-review"><h2>Perlu ditinjau</h2>
     <button onClick={()=>open({mode:'photo'})}><span aria-hidden="true">▧</span>{summary.missing} produk belum punya foto <span aria-hidden="true">→</span></button>
     <button onClick={()=>open({mode:'price'})}><span aria-hidden="true">◇</span>{summary.stale} harga perlu diperiksa <span aria-hidden="true">→</span></button>
    </section>
    <section className="overview-card"><h2>Aktivitas tim</h2>{summary.events.length?<ul className="overview-events">{summary.events.map((event,index)=><li key={index}><span><b>{event.actor_email??'Akun tidak tercatat'}</b> {actions[event.action]??event.action} {event.products?.name??''}</span><time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString('id-ID',{dateStyle:'short',timeStyle:'short'})}</time></li>)}</ul>:<p>Belum ada aktivitas tercatat.</p>}</section>
    <section className="overview-card"><h2>Statistik afiliasi</h2><p className="overview-tracking">Pelacakan belum aktif</p></section>
   </div>
  </>}
 </div>;
}
