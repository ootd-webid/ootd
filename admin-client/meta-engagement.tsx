import {useEffect,useRef,useState} from 'react';
import {requireAdmin} from './auth';
import {number as nf,sourceLabels} from '../lib/studio-analytics';
import {metaExperiments,type MetaEvidenceGroup} from '../lib/social-intelligence';
type Row={queue_id:string;platform:string;slot:string;published_at:string|null;observed_at:string;reactions:number|null;comments:number|null;state:string};
type Sample={rows:Row[];as_of:string};
const labels:Record<string,string>={facebook_feed:'Facebook · Foto/feed',facebook_reels:'Facebook · Reels',facebook_text:'Facebook · Narasi',instagram_feed:'Instagram · Foto/feed',instagram_reels:'Instagram · Reels'};
const states:Record<string,string>={measured:'Tercatat',partial:'Sebagian',unavailable:'Tidak tersedia',permission_missing:'Izin belum tersedia'};
const time=(s:string)=>new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short'});
const number=(n:number|null)=>n===null?'—':nf.format(n);
type History={as_of:string;sync:{state:string;finished_at:string|null};coverage:{channel:string;published:number;observed:number;comparable:number}[];groups:MetaEvidenceGroup[];rows:(Row&{day_one_at:string|null;day_one_reactions:number|null;day_one_comments:number|null})[]};
function MetaHistory({start,end}:{start:string;end:string}){
 const [report,setReport]=useState<History|null>(null),[error,setError]=useState(false);
 useEffect(()=>{let alive=true;setReport(null);setError(false);void (async()=>{try{const c=await requireAdmin(),r=await c.rpc('ootd_meta_engagement_history',{start_on:start,end_on:end});const d=r.data as History|null;if(r.error||!d||!Array.isArray(d.coverage)||!Array.isArray(d.groups)||!Array.isArray(d.rows))throw Error('invalid');if(alive)setReport(d);}catch{if(alive)setError(true);}})();return()=>{alive=false;};},[start,end]);
 return <details className="intelligence-detail"><summary>Riwayat otomatis &amp; evaluasi usia setara</summary>
 {error&&<p role="status">Riwayat belum tersedia.</p>}{!report&&!error&&<p role="status">Memuat riwayat…</p>}
 {report&&<><small className="muted">Sinkronisasi: {report.sync?.finished_at?time(report.sync.finished_at)+' WIB · '+report.sync.state:'belum ada hasil'}. Koleksi otomatis hanya untuk publikasi 30 hari terakhir.</small>
 <div className="intelligence-lines">{report.coverage.map(c=><div key={c.channel}><strong>{c.channel==='facebook'?'Facebook':'Instagram'}</strong><small>{c.observed}/{c.published} diobservasi · {c.comparable} sampel usia 24–28 jam</small></div>)}</div>
 <p className="analytics-footnote">Perbandingan hanya berdasarkan sampel lengkap 24–28 jam, minimal 5 per grup platform, format, dan jam jadwal. Tidak mengubah jadwal otomatis; jumlah interaksi bukan tingkat engagement atau konversi.</p>
 <section aria-label="Eksperimen konten Meta"><h4>Rekomendasi eksperimen Meta</h4>
 <p className="analytics-footnote">Format dibandingkan pada jam yang sama; jam dibandingkan untuk format yang sama. Minimal 5 sampel lengkap per kelompok. Tidak mengukur sebab-akibat.</p>
 {metaExperiments(report.groups).length?<ul>{metaExperiments(report.groups).map(e=><li key={[e.channel,e.dimension,e.context].join(':')}><strong>{sourceLabels[e.channel]} · {e.dimension==='hour'?'Uji jam '+String(e.best.hour).padStart(2,'0')+':00 WIB ('+e.context+')':'Uji format '+e.best.content_kind+' pada '+e.context.padStart(2,'0')+':00 WIB'}</strong> — {nf.format(e.best.mean_interactions)} vs {nf.format(e.comparison.mean_interactions)} interaksi rata-rata ({e.best.samples} vs {e.comparison.samples} sampel). Pembanding: {e.dimension==='hour'?String(e.comparison.hour).padStart(2,'0')+':00 WIB':e.comparison.content_kind}.</li>)}</ul>:<p className="muted">Belum cukup sampel pembanding dengan usia, platform dan format atau jam yang setara.</p>}
 </section>
 {report.groups.length>0?<div className="analytics-table-scroll" role="region" aria-label="Grup interaksi" tabIndex={0}><table><thead><tr><th>Platform</th><th>Format</th><th>Jam WIB</th><th>Sampel</th><th>Rata-rata interaksi</th></tr></thead><tbody>{report.groups.map(g=><tr key={[g.channel,g.content_kind,g.hour].join(':')}><th scope="row">{g.channel}</th><td>{g.content_kind}</td><td>{String(g.hour).padStart(2,'0')}:00</td><td>{g.samples}</td><td>{nf.format(g.mean_interactions)}</td></tr>)}</tbody></table></div>:<p>Belum cukup sampel untuk perbandingan.</p>}
 <div className="analytics-table-scroll" role="region" aria-label="Riwayat pengukuran" tabIndex={0}><table><thead><tr><th>Konten</th><th>Jadwal WIB</th><th>Reaksi/suka terakhir</th><th>Komentar terakhir</th><th>Interaksi hari pertama</th></tr></thead><tbody>{report.rows.map(r=><tr key={r.queue_id}><th scope="row">{labels[r.platform]??r.platform}</th><td>{time(r.slot)}</td><td>{number(r.reactions)}</td><td>{number(r.comments)}</td><td>{r.day_one_reactions===null||r.day_one_comments===null?'—':nf.format(r.day_one_reactions+r.day_one_comments)}</td></tr>)}</tbody></table></div>
 <small className="muted">Maksimal 100 publikasi terbaru dalam tabel. — berarti belum terukur.</small></>}
 </details>;
}
const capabilityLabels:Record<string,string>={fb_post_reactions:'Facebook · Reaksi postingan',fb_reel_reactions:'Facebook · Reaksi Reels',fb_page_views:'Facebook · Tayangan halaman',fb_reel_likes_insight:'Facebook · Reaksi menurut jenis',fb_reel_retention:'Facebook · Retensi Reels',ig_account_reach:'Instagram · Jangkauan akun',ig_media_reach:'Instagram · Jangkauan konten',ig_media_views:'Instagram · Views konten'};
const capabilityStates:Record<string,string>={available:'Terukur',scope_missing:'Izin token kurang',no_sample:'Belum ada sampel',no_data:'Data belum tersedia',permission_denied:'Akses ditolak',rate_limited:'Batas API',request_rejected:'Permintaan ditolak',unavailable:'Gangguan / belum tersedia'};
type CapabilityReport={as_of:string;rows:{key:string;state:string;missing_scopes:string[]}[]};
function MetaCapabilities(){
 const [report,setReport]=useState<CapabilityReport|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const request=useRef(0);
 useEffect(()=>()=>{request.current++;},[]);
 async function inspect(){
  const seq=++request.current;setBusy(true);setError(false);
  try{
   const c=await requireAdmin(),r=await c.functions.invoke('ootd-social',{body:{action:'meta_capability_probe'}});
   const d=r.data as CapabilityReport|null;
   if(r.error||!d||typeof d.as_of!=='string'||!Array.isArray(d.rows)||d.rows.some(x=>!Object.hasOwn(capabilityLabels,x.key)||!Object.hasOwn(capabilityStates,x.state)||!Array.isArray(x.missing_scopes)))throw Error('invalid');
   if(request.current===seq)setReport(d);
  }catch{if(request.current===seq)setError(true);}finally{if(request.current===seq)setBusy(false);}
 }
 return <details className="intelligence-detail"><summary>Kemampuan API Meta</summary>
 <p className="analytics-footnote">Uji baca saja menggunakan koneksi saat ini dan konten OOTD yang telah terbit. Tidak meminta izin baru, mengirim konten, atau mengubah mode aplikasi. Hasil berlaku untuk sampel yang diuji, bukan seluruh akun atau jenis konten.</p>
 <button className="btn alt" type="button" disabled={busy} onClick={()=>void inspect()}>{busy?'Memeriksa…':'Periksa kemampuan Meta'}</button>
 {error&&<p role="status">Pemeriksaan belum berhasil. {report?'Hasil terakhir tetap ditampilkan.':''}</p>}
 {report&&<><small className="muted">Diperiksa {time(report.as_of)} WIB</small>
 <div className="intelligence-lines">{report.rows.map(r=><div key={r.key}><strong>{capabilityLabels[r.key]}</strong><small>{capabilityStates[r.state]}{r.missing_scopes.length?' · '+r.missing_scopes.join(', '):''}</small></div>)}</div>
 <p className="analytics-footnote">Permintaan ditolak tidak otomatis berarti perlu verifikasi bisnis. Data kosong berbeda dengan nilai nol; hasil uji tidak mengaktifkan fitur apa pun.</p></>}
 </details>;
}

export function MetaEngagement({start,end}:{start:string;end:string}){
 const [sample,setSample]=useState<Sample|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const request=useRef(0);
 useEffect(()=>{request.current++;setSample(null);setBusy(false);setError(false);return()=>{request.current++;};},[start,end]);
 async function load(){
  const seq=++request.current;setBusy(true);setError(false);
  try{const c=await requireAdmin();const r=await c.functions.invoke('ootd-social',{body:{action:'meta_engagement_sample',start,end}});
   const d=r.data as Sample|null;
   if(r.error||!d||!Array.isArray(d.rows)||typeof d.as_of!=='string')throw Error('invalid');
   if(request.current===seq)setSample(d);
  }catch{if(request.current===seq)setError(true);}finally{if(request.current===seq)setBusy(false);}
 }
 return <div className="intelligence-detail" aria-label="Engagement Meta asli"><div className="section-head"><h3>Engagement asli Meta</h3><button className="btn alt" type="button" onClick={()=>void load()} disabled={busy}>{busy?'Mengambil…':'Ambil data Meta'}</button></div>
 <p className="analytics-footnote">Sampel hingga 5 publikasi terbaru per platform pada rentang jadwal terpilih. Reaksi Facebook dan suka Instagram berasal dari API; komentar mencakup komentar yang dihitung platform. Angka kumulatif saat diambil, bukan impresi, konversi, atau perbandingan pada usia konten yang sama.</p>
 {error&&<p role="status">Data Meta belum bisa diambil. Periksa koneksi atau izin. {sample?'Data terakhir tetap ditampilkan.':''}</p>}
 {sample&&<><small className="muted">Diambil {time(sample.as_of)} WIB · — berarti metrik tidak tersedia, bukan nol.</small>
 <div className="analytics-table-scroll" role="region" aria-label="Engagement per publikasi" tabIndex={0}><table><thead><tr><th>Konten</th><th>Jadwal WIB</th><th>Reaksi/suka</th><th>Komentar</th><th>Status</th></tr></thead><tbody>{sample.rows.map(r=><tr key={r.queue_id}><th scope="row">{labels[r.platform]??r.platform}</th><td>{time(r.slot)}</td><td>{number(r.reactions)}</td><td>{number(r.comments)}</td><td>{states[r.state]??'Tidak tersedia'}</td></tr>)}</tbody></table></div>
 {!sample.rows.length&&<p>Belum ada publikasi terkonfirmasi pada rentang ini.</p>}</>}
 <MetaHistory start={start} end={end}/>
 <MetaCapabilities/>
 </div>;
}
