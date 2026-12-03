import {useEffect,useState} from 'react';
import {type Purpose} from '../supabase/functions/ootd-cover/model';
import {requireAdmin} from './auth';
type Usage={input_tokens?:number;output_tokens?:number;total_tokens?:number};
type Job={id:string;product_id:string;state:string;model:string;purpose?:Purpose;fidelity:string|null;error_code:string|null;usage:Usage|null;verification_usage:Usage|null;verification_result?:{reason?:string};automatic:boolean;created_at:string;updated_at:string;products:{name:string}|{name:string}[]|null;current:boolean};
type Snapshot={settings:{enabled:boolean;style:string;updated_at:string};jobs:Job[];covered:string[]};
const statuses:Record<string,string>={queued:'Dalam antrean',generating:'Membuat foto',generated:'Foto dibuat',processing:'Memvalidasi',ready:'Siap terbit',published:'Berhasil terbit',failed:'Gagal'};
const pending=(j:Job)=>['queued','generating','generated','processing','ready'].includes(j.state);
const fmt=(v:string)=>new Date(v).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'});
const tokens=(u:Usage|null)=>u?.total_tokens!=null?u.total_tokens.toLocaleString('id-ID')+' token':'Tidak tercatat';
async function call<T=Snapshot>(action:string,body:Record<string,unknown>={}):Promise<T>{
 const client=await requireAdmin();const {data}=await client.auth.getSession();if(!data.session)throw Error('Sesi berakhir.');
 const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-cover',{method:'POST',cache:'no-store',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action,...body})});
 const json=await r.json();if(!r.ok)throw Error(json.error||'Layanan visual AI belum tersedia.');return json;
}
export function CoverAutomation({products}:{products:{id:string;name:string}[]}){
 const [data,setData]=useState<Snapshot|null>(null),[busy,setBusy]=useState(true),[message,setMessage]=useState(''),[error,setError]=useState(false),[selected,setSelected]=useState(products[0]?.id??''),[confirm,setConfirm]=useState<'generate'|'restore'|null>(null);
 async function run(action:string,body:Record<string,unknown>={},success=''){
  setBusy(true);setMessage('');setError(false);
  try{setData(await call(action,body));setMessage(success);setConfirm(null);}
  catch(e){setError(true);setMessage(e instanceof Error?e.message:'Permintaan gagal.');}finally{setBusy(false);}
 }
 useEffect(()=>{let active=true;void call('cover_status').then(d=>{if(active)setData(d);}).catch(e=>{if(active){setError(true);setMessage(e.message);}}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[]);
 useEffect(()=>{if(busy||!data?.jobs.some(pending))return;let active=true;const timer=window.setInterval(()=>{void call('cover_status').then(d=>{if(active)setData(d);}).catch(()=>{});},20000);return()=>{active=false;window.clearInterval(timer);};},[busy,data]);
 const [purpose,setPurpose]=useState<Purpose>('catalog_cover');
 const [preview,setPreview]=useState<{id:string;url:string}|null>(null);
 async function showPreview(id:string){setBusy(true);setError(false);setMessage('');setPreview(null);try{const r=await call<{job:{preview:string|null}}>('cover_preview',{job_id:id});if(!r.job.preview)throw Error('Pratinjau belum tersedia.');setPreview({id,url:r.job.preview});}catch(e){setError(true);setMessage(e instanceof Error?e.message:'Pratinjau gagal.');}finally{setBusy(false);}}
 const covered=data?.covered.includes(selected)??false,working=data?.jobs.some(j=>j.product_id===selected&&pending(j))??false;
 const name=products.find(p=>p.id===selected)?.name??'';
 return <div className="automation-grid cover-automation-grid">
 {message&&<p role={error?'alert':'status'} className={'automation-notice'+(error?' is-error':'')}>{message}</p>}
 <section className="panel">
 <div className="section-head"><h2>AI Product Cover</h2>{data&&<label className="check"><input type="checkbox" role="switch" aria-label="Otomatis membuat cover AI" disabled={busy} checked={data.settings.enabled} onChange={e=>void run('cover_configure',{enabled:e.target.checked,version:data.settings.updated_at},'Pengaturan disimpan.')}/> {data.settings.enabled?'Aktif':'Nonaktif'}</label>}</div>
 <p className="muted">Buat foto utama baru dari foto asli saat produk baru diterbitkan. Komposisi mengikuti kategori dan nama produk; foto yang gagal validasi detail atau fokus visual tidak menggantikan foto utama.</p>
 <div className="publication-preferences"><div><small>Gaya visual</small><div><strong>Soft Luxury</strong></div></div><div><small>Penyedia AI</small><div><strong>OpenAI</strong></div></div></div>
 <p className="muted">Hanya produk baru setelah fitur diaktifkan. Foto asli tetap tersedia. Pemrosesan menggunakan kuota API.</p>
 {!data&&<button type="button" className="btn alt" disabled={busy} onClick={()=>void run('cover_status')}>{busy?'Memuat…':'Muat ulang'}</button>}
 </section>
 <section className="panel"><div className="section-head"><h2>Kelola foto utama</h2><button type="button" className="btn alt" disabled={busy} onClick={()=>void run('cover_status')}>Perbarui</button></div>
 <label className="automation-field">Produk<select value={selected} disabled={busy||!data} onChange={e=>{setSelected(e.target.value);setConfirm(null);}}><option value="">Pilih produk</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label>Tujuan gambar<select value={purpose} disabled={busy} onChange={e=>{setPurpose(e.target.value as Purpose);setConfirm(null);}}><option value="catalog_cover">Katalog · 4:5</option><option value="social_thumbnail_feed">Feed sosial · 4:5</option><option value="social_thumbnail_vertical">Reels / Story / TikTok · 9:16</option></select></label><p className="muted">Varian sosial dibuat saat diminta dari foto asli. Hasil yang sudah tersedia digunakan kembali. Publikasi sosial tetap manual.</p>
 {selected&&<p className="muted">{working?'Sedang diproses':covered?'Foto AI aktif sebagai foto utama':'Menggunakan foto asli'}</p>}
 <div className="automation-actions"><button className="btn" disabled={busy||!data||!selected||working} onClick={()=>setConfirm('generate')}>{purpose==='catalog_cover'?'Siapkan cover katalog':'Siapkan thumbnail sosial'}</button><button className="btn alt" disabled={busy||!data||!selected||working||!covered} onClick={()=>setConfirm('restore')}>Pulihkan foto asli</button></div>
 {confirm&&<div className="automation-confirm"><p>{confirm==='generate'?'Buat foto baru untuk '+name+'? Kuota OpenAI digunakan; foto saat ini tetap tampil hingga foto baru lolos validasi.':'Kembalikan foto asli '+name+' sebagai foto utama?'}</p><div className="automation-actions"><button className="btn alt" disabled={busy} onClick={()=>setConfirm(null)}>Batal</button><button className="btn" disabled={busy} onClick={()=>void run(confirm==='generate'?'cover_enqueue':'cover_restore',{product_id:selected,purpose},confirm==='generate'?'Gambar diproses atau hasil tersimpan digunakan kembali.':'Foto asli dipulihkan.')}>Konfirmasi</button></div></div>}
 </section>
 <section className="panel cover-history"><div className="section-head"><h2>Riwayat generasi</h2><small>50 aktivitas terakhir</small></div>
 {!data?.jobs.length&&<p className="muted">{busy?'Memuat…':'Belum ada riwayat generasi.'}</p>}
 {data?.jobs.map(j=>{const p=Array.isArray(j.products)?j.products[0]:j.products;return <div className="automation-event" key={j.id}><div><strong>{p?.name??j.product_id}</strong> <span className="sync-badge">{j.state==='published'&&j.purpose&&j.purpose!=='catalog_cover'?'Media siap · publikasi manual':statuses[j.state]??j.state}</span>{j.current&&<span className="sync-badge">Cover aktif</span>}</div><small>{fmt(j.created_at)} WIB · {j.automatic?'Otomatis':'Manual'} · {j.model} · {j.purpose??'catalog_cover'}</small><small>Generasi: {tokens(j.usage)} · Validasi: {tokens(j.verification_usage)}{j.fidelity?' · '+(j.fidelity==='pass'?'Validasi lulus':'Perlu tinjauan'):''}</small>{j.verification_result?.reason&&<small>Penilaian: {j.verification_result.reason}</small>}{j.error_code&&<small role="status">Kegagalan: {j.error_code}</small>}{['generated','processing','ready','published','failed'].includes(j.state)&&<div><button type="button" className="btn alt" disabled={busy} onClick={()=>void showPreview(j.id)}>Lihat hasil foto</button>{preview?.id===j.id&&<button type="button" className="btn alt" onClick={()=>setPreview(null)}>Tutup</button>}</div>}{preview?.id===j.id&&<div><img src={preview.url} alt="Pratinjau foto AI" loading="lazy" style={{width:'100%',maxWidth:220,borderRadius:10}}/><a href={preview.url} target="_blank" rel="noopener noreferrer">Buka gambar untuk publikasi manual</a></div>}</div>;})}
 </section></div>;
}
