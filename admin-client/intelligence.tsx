import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';
import {trafficAdvice} from '../lib/traffic';
type Counter={views:number;clicks:number};
type Connection={state:string;checked_at:string|null;expires_at:string|null;data_expires_at?:string|null;enabled?:boolean};
type SeasonReport={day:string;occasion:{label:string;event_date:string;angle:string;categories:string[];source_url:string|null}|null;next:{label:string;starts_on:string;event_date:string;source_url:string|null}|null;trend:{category:string;source_url:string;source_date:string;checked_on:string}|null;last_research:{day:string;state:string}|null};
type Report={seasonal?:SeasonReport;as_of:string;horizon_hours:number;meta:{enabled:boolean;publisher_enabled:boolean;cooldown:number;expected:number;prepared:number;media_ready:number;unfilled:number;connection:Connection|null};editorial:{enabled:boolean;ready:number;generating:number;failed:number}|null;threads:{queued:number;published_7d:number;measured_24h:number;connection:Connection|null};drive:{total:number;synced:number;errors:number};market:{active_products:number;unavailable_checks:number;last_check:string|null};storage:{bucket:string;files:number;bytes:number}[];publication_7d:{platform:string;state:string;total:number}[];errors:{channel:string;code:string;slot:string}[];traffic:Counter&{days:number;product_views:number;first_day:string|null;products:(Counter&{id:string;name:string})[];sources:(Counter&{source:string})[];daily:(Counter&{day:string})[]};ai:{day:string;gemini_calls:number;blocked_until:string|null}|null;cover:{failed_7d:number;published_7d:number};jobs:{name:string;active:boolean;last_status:string|null;last_run:string|null}[]};
const nf=new Intl.NumberFormat('id-ID'),num=(x:number)=>nf.format(x),mb=(n:number)=>nf.format(Math.round(n/10000)/100)+' MB';
const time=(value:string|null)=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short'}):'—';
const channels:Record<string,string>={direct:'Langsung',facebook:'Facebook',instagram:'Instagram',threads:'Threads',pinterest:'Pinterest',whatsapp:'WhatsApp',google:'Google',other:'Lainnya'};
const buckets:Record<string,string>={'fashion-images':'Foto katalog','product-videos':'Video katalog','ootd-social-media':'Cache publikasi','ootd-media-masters':'Master sementara'};
function connection(c:Connection|null){if(!c)return 'Belum tersedia';if(c.state!=='valid')return c.state==='disconnected'?'Belum terhubung':'Perlu pemeriksaan';if([c.expires_at,c.data_expires_at].some(v=>v&&Date.parse(v)<=Date.now()))return 'Kedaluwarsa';return 'Valid saat diperiksa';}
export function Intelligence({open,content}:{open:(id:string)=>void;content:()=>void}){
 const [report,setReport]=useState<Report|null>(null),[error,setError]=useState(''),[revision,reload]=useState(0),[busy,setBusy]=useState(true);
 useEffect(()=>{let alive=true,inFlight=false;const load=async()=>{if(inFlight||document.visibilityState==='hidden')return;inFlight=true;setBusy(true);try{const client=await requireAdmin();const r=await client.rpc('ootd_intelligence_report');if(r.error||!r.data)throw Error('Laporan belum dapat dimuat.');if(alive){setReport(r.data as Report);setError('');}}catch{if(alive)setError('Laporan belum dapat dimuat. Coba lagi.');}finally{inFlight=false;if(alive)setBusy(false);}};void load();const timer=window.setInterval(()=>void load(),60000);return()=>{alive=false;window.clearInterval(timer);};},[revision]);
 const r=report,posted=r?.publication_7d.filter(p=>p.state==='published').reduce((n,p)=>n+p.total,0)??0,failed=r?.publication_7d.filter(p=>p.state==='failed'||p.state==='uncertain').reduce((n,p)=>n+p.total,0)??0;
 const advice=r?trafficAdvice(r.traffic.products):null;
 return <section className="overview-card intelligence" aria-label="OOTD Intelligence">
 <div className="section-head"><div><h2>OOTD Intelligence</h2><small className="muted">{r?'Diperbarui '+time(r.as_of)+' WIB':'Ringkasan operasional'}</small></div><button className="btn alt" type="button" disabled={busy} onClick={()=>reload(v=>v+1)}>Muat ulang</button></div>
 {error&&<p role="status">{error}{r?' Menampilkan data terakhir.':''}</p>}{!r&&busy&&<p role="status">Memuat Intelligence…</p>}
 {r&&<>
 <div className="intelligence-grid">
 <div><small>Media Meta · 72 jam</small><strong>{num(r.meta.media_ready)}/{num(r.meta.expected)}</strong><span>{num(r.meta.unfilled)} slot belum terisi</span></div>
 <div><small>Narasi Facebook · 72 jam</small><strong>{num(r.editorial?.ready??0)}</strong><span>{r.editorial?.failed??0} gagal · {r.editorial?.generating??0} diproses</span></div>
 <div><small>Terbit Meta · 7 hari</small><strong>{num(posted)}</strong><span>{num(failed)} gagal / belum pasti</span></div>
 <div><small>Storage</small><strong>{mb(r.storage.reduce((n,b)=>n+b.bytes,0))}</strong><span>Drive {r.drive.synced}/{r.drive.total} tersinkron</span></div>
 </div>
 {r.seasonal&&<details className="intelligence-detail" open><summary>Kalender &amp; riset konten</summary>
 <div className="intelligence-lines">
 <div><strong>{r.seasonal.occasion?.label??'Tema evergreen'}</strong><small>{r.seasonal.occasion?.angle??'Tidak ada momen aktif'}</small></div>
 {!!r.seasonal.occasion?.categories.length&&<p className="muted">Prioritas katalog: {r.seasonal.occasion.categories.join(', ')}. Rotasi normal tetap dipakai Senin dan Kamis.</p>}
 {r.seasonal.occasion?.source_url&&<p><a className="text-link" href={r.seasonal.occasion.source_url} target="_blank" rel="noopener noreferrer">Sumber kalender resmi</a></p>}
 {r.seasonal.next&&<div><strong>{r.seasonal.next.label}</strong><small>Persiapan mulai {r.seasonal.next.starts_on}</small></div>}
 <div><strong>Inspirasi internet</strong><small>{r.seasonal.trend?.category??'Belum ada sumber segar terverifikasi'}</small></div>
 {r.seasonal.trend&&<p><a className="text-link" href={r.seasonal.trend.source_url} target="_blank" rel="noopener noreferrer">Artikel rujukan · {r.seasonal.trend.source_date}</a> · bukan bukti tren penjualan.</p>}
 <p className="muted">Riset harian 03.50 WIB · {r.seasonal.last_research?r.seasonal.last_research.day+' · '+r.seasonal.last_research.state:'belum dijalankan'}. Tidak mengubah draf yang sudah siap.</p>
 </div></details>}
 <details className="intelligence-detail"><summary>Perlu perhatian</summary>
 <div className="intelligence-lines">
 {r.meta.unfilled>0&&<p>{r.meta.unfilled} slot Meta belum terisi. Jeda produk {r.meta.cooldown} hari dapat membatasi pilihan. <button type="button" className="btn alt" onClick={content}>Lihat konten</button></p>}
 {r.market.unavailable_checks>0&&<p>{r.market.unavailable_checks} pemeriksaan marketplace belum berhasil. Ini bukan bukti stok habis atau tautan rusak.</p>}
 {r.drive.errors>0&&<p>{r.drive.errors} antrean arsip bermasalah.</p>}
 {r.cover.failed_7d>0&&<p>{r.cover.failed_7d} pekerjaan cover AI gagal dalam 7 hari terakhir.</p>}
 {r.errors.map((e,i)=><div key={e.channel+e.slot+i}><strong>{e.channel}</strong><small>{time(e.slot)} · {e.code}</small></div>)}
 {!r.meta.unfilled&&!r.market.unavailable_checks&&!r.drive.errors&&!r.cover.failed_7d&&!r.errors.length&&<p>Tidak ada masalah yang terdeteksi pada laporan ini.</p>}
 </div></details>
 <details className="intelligence-detail" open><summary>Analitik afiliasi · 30 hari</summary>
 <div className="intelligence-grid intelligence-traffic">
 <div><small>Tampilan website</small><strong>{num(r.traffic.views)}</strong><span>Hitungan agregat</span></div>
 <div><small>Tampilan produk</small><strong>{num(r.traffic.product_views)}</strong><span>Bukan pengunjung unik</span></div>
 <div><small>Klik marketplace</small><strong>{num(r.traffic.clicks)}</strong><span>Bukan transaksi atau komisi</span></div>
 </div>
 {r.traffic.first_day?<small className="muted">Data tersedia sejak {r.traffic.first_day}. Statistik perkiraan; klik langsung dari media sosial ke marketplace tidak tercatat.</small>:<p className="muted">Belum ada data trafik terukur. Rekomendasi berbasis performa belum dapat dihitung.</p>}
 {r.traffic.products.length>0&&<div className="intelligence-lines"><h3>Produk berdasarkan klik</h3>{r.traffic.products.map(p=><div key={p.id}><button type="button" className="intelligence-link" onClick={()=>open(p.id)}>{p.name}</button><small>{num(p.views)} tampilan · {num(p.clicks)} klik</small></div>)}</div>}
 {r.traffic.sources.length>0&&<div className="intelligence-lines"><h3>Sumber trafik</h3>{r.traffic.sources.map(s=><div key={s.source}><strong>{channels[s.source]??s.source}</strong><small>{num(s.views)} tampilan · {num(s.clicks)} klik</small></div>)}</div>}
 <p className="intelligence-advice"><strong>Strategi konten</strong><br/>{advice?'Pertimbangkan produk '+advice.name+' untuk eksperimen konten berikutnya ('+num(advice.views)+' tampilan, '+num(advice.clicks)+' klik). Ini sinyal observasional, bukan prediksi penjualan.':'Kumpulkan sedikitnya 50 tampilan dan 5 klik per produk sebelum memberi rekomendasi awal.'} Jadwal tidak diubah otomatis.</p>
 <small className="muted">Threads: {r.threads.measured_24h} konten memiliki pengukuran 24 jam. Bukti per kelompok minimal 5 sampel diperlukan untuk strategi adaptif.</small>
 </details>
 <details className="intelligence-detail"><summary>Kesehatan sistem</summary>
 <div className="intelligence-lines">
 <div><strong>Meta</strong><small>{connection(r.meta.connection)} · {r.meta.enabled&&r.meta.publisher_enabled?'Publikasi aktif':'Publikasi dijeda'}</small></div>
 <div><strong>Threads</strong><small>{connection(r.threads.connection)} · {r.threads.queued} antrean 72 jam</small></div>
 <div><strong>Gemini</strong><small>{r.ai?num(r.ai.gemini_calls)+' panggilan tercatat pada '+r.ai.day:'Telemetri belum tersedia'} · bukan sisa kuota API</small></div>
 {r.storage.map(b=><div key={b.bucket}><strong>{buckets[b.bucket]??b.bucket}</strong><small>{num(b.files)} file · {mb(b.bytes)}</small></div>)}
 {r.jobs.map(j=><div key={j.name}><strong>{j.name.replace(/^ootd-/,'')}</strong><small>{j.active?'Aktif':'Nonaktif'} · {j.last_status??'Belum ada eksekusi'} · {time(j.last_run)}</small></div>)}
 </div><small className="muted">Status scheduler tidak menjamin keberhasilan publikasi di platform eksternal.</small></details>
 </>}
 </section>;
}
