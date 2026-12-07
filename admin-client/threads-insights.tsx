import {useEffect,useRef,useState} from 'react';
import {insightNames,type InsightGroup,type Insights} from '../supabase/functions/ootd-social/threads-insights';
type Report={sync:{state:string;checked_at:string|null;error_code:string|null};posts:{id:string;slot:string;style:string;topic:string;source:string;caption:string;remote_id:string;metrics:Insights|null;observed_at:string|null;day_one_at:string|null;error_code:string|null}[];groups:InsightGroup[]};
type Props={request:<T>(action:string,body?:Record<string,unknown>)=>Promise<T>};
const metricLabels={views:'Tayangan',likes:'Suka',replies:'Balasan',reposts:'Repost',quotes:'Kutipan',shares:'Bagikan'};
const styles:Record<string,string>={conversation:'Percakapan',soft:'Soft selling',education:'Edukasi',interaction:'Interaksi',direct:'Direct selling'};
const fmt=(n:number|null|undefined)=>n==null?'—':n.toLocaleString('id-ID');
const when=(v:string|null)=>v?new Date(v).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':'Belum tersedia';
export function ThreadsInsights({request}:Props){
 const [data,setData]=useState<Report|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[dimension,setDimension]=useState<'style'|'hour'|'topic'>('style');
 const locked=useRef(false);
 async function load(refresh=false){if(locked.current)return;locked.current=true;setBusy(true);setError('');try{setData(await request<Report>(refresh?'threads_insights_refresh':'threads_insights_status'));}catch{setError('Statistik Threads belum dapat dimuat.');}finally{locked.current=false;setBusy(false);}}
 useEffect(()=>{void load();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load();},30000);return()=>window.clearInterval(timer);},[]);
 const posts=data?.posts??[],measured=posts.filter(p=>p.metrics!==null),groups=(data?.groups??[]).filter(g=>g.dimension===dimension);
 const summary=insightNames.map(name=>{const available=measured.filter(p=>p.metrics?.[name]!=null);return {name,total:available.length?available.reduce((sum,p)=>sum+(p.metrics?.[name]??0),0):null,covered:available.length};});
 const comparable=groups.filter(g=>g.samples>=5);const best=comparable.length>=2?[...comparable].sort((a,b)=>b.avg_views-a.avg_views)[0]:null;
 return <section className="panel"><div className="section-head"><h3>Threads Insights</h3><button type="button" className="btn alt" disabled={busy} onClick={()=>void load(true)}>Sinkronkan</button></div><small>Statistik asli Meta · postingan OOTD 30 hari terakhir · sinkronisasi tiap 30 menit</small>
 {error&&<p role="alert">{error}</p>}
 {data?.sync?.state==='permission_missing'&&<p role="status">Izin threads_manage_insights belum tersedia. Tambahkan izin di Meta Developers, buat token baru dan perbarui token Threads di Studio. Publikasi tidak terpengaruh.</p>}
 {data?.sync?.state==='syncing'&&<p role="status">Sinkronisasi sedang berjalan.</p>}
 {['error','partial'].includes(data?.sync?.state??'')&&<p role="status">Sebagian statistik belum dapat diperbarui. Data terakhir tetap ditampilkan.</p>}
 <p className="muted">Terakhir diperiksa: {when(data?.sync?.checked_at??null)} · {measured.length}/{posts.length} postingan memiliki data.</p>
 <div className="automation-grid">{summary.map(m=><div className="automation-event" key={m.name}><small>{metricLabels[m.name]}</small><strong>{fmt(m.total)}</strong><small>{m.covered}/{posts.length} pos terukur</small></div>)}</div>
 <div className="section-head"><h3>Performa 24–28 jam</h3><select aria-label="Kelompok performa" value={dimension} onChange={e=>setDimension(e.target.value as typeof dimension)}><option value="style">Gaya caption</option><option value="hour">Jam WIB</option><option value="topic">Topik</option></select></div>
 <small>Posting otomatis saja, usia sebanding. Interaksi = suka + balasan + repost + kutipan. Tidak mengukur konversi atau pengguna unik.</small>
 {!groups.length?<p className="muted">Belum ada sampel yang cukup umur.</p>:groups.map(g=><div className="automation-event" key={g.dimension+g.label}><strong>{dimension==='style'?(styles[g.label]??g.label):g.label}</strong><small>{g.samples} pos · rata-rata {fmt(g.avg_views)} tayangan · {fmt(g.avg_interactions)} interaksi</small><small>{fmt(g.interactions_per_100_views)} interaksi per 100 tayangan {g.samples<5?'· sampel terbatas':''}</small></div>)}
 <p className="muted">{best?'Sinyal awal: '+(styles[best.label]??best.label)+' memiliki rata-rata tayangan tertinggi di antara kelompok dengan minimal 5 pos. Bukan bukti sebab-akibat.':'Perlu minimal dua kelompok dengan masing-masing 5 pos untuk perbandingan awal.'} Jadwal tidak diubah otomatis.</p>
 <details><summary>Statistik per postingan ({posts.length})</summary>{posts.map(p=><div className="automation-event" key={p.id}><strong>{p.topic}</strong><small>{when(p.slot)} · {styles[p.style]??p.style}</small><p style={{whiteSpace:'pre-wrap'}}>{p.caption}</p>{p.metrics?<small>{insightNames.map(n=>metricLabels[n]+': '+fmt(p.metrics?.[n])).join(' · ')}</small>:<small>Data belum tersedia</small>}<small>Diambil: {when(p.observed_at)}</small>{p.error_code&&<small>Sinkronisasi terakhir belum berhasil</small>}</div>)}</details>
 </section>;
}
