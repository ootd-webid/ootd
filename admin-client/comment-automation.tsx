import {useEffect,useRef,useState} from 'react';
import {reviewIntent,intentLabels,intentActions} from '../supabase/functions/ootd-social/engagement-intent';
import {commentScopes} from '../supabase/functions/ootd-social/comment-policy';
type Mode='off'|'review'|'auto';
type Setting={provider:string;mode:Mode;revision:number;checked_at:string|null;check_code:string|null};
type Receipt={provider:string;comment_id:string;post_id:string;state:string;reason:string;excerpt:string|null;proposal:string|null;created_at:string};
type Snapshot={settings:Setting[];receipts:Receipt[]};
const names:Record<string,string>={facebook:'Facebook',instagram:'Instagram',threads:'Threads'};
const status:Record<string,string>={ready:'Izin terverifikasi',permission_missing:'Izin komentar belum lengkap',provider_unavailable:'Provider belum dapat diperiksa',no_recent_posts:'Belum ada posting terbaru'};
const state:Record<string,string>={review:'Tinjau',skipped:'Sudah ada balasan',sending:'Mengirim',replied:'Dibalas',uncertain:'Periksa platform — jangan ulang'};
function reviewSummary(r:Receipt){
 if(r.state==='uncertain')return 'Periksa di platform; jangan kirim ulang.';
 if(r.state!=='review')return null;
 if(r.reason==='sensitive')return intentActions.sensitive;
 if(r.reason==='existing_reply')return 'Sudah ada balasan; jangan ulang.';
 if(r.reason==='positive')return 'Apresiasi sederhana; tinjau usulan sebelum membalas.';
 const intent=reviewIntent(r.excerpt);
 return intentLabels[intent]+'. '+intentActions[intent];
}
export function CommentAutomation({request}:{request:<T>(action:string,body?:Record<string,unknown>)=>Promise<T>}){
 const [data,setData]=useState<Snapshot|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 async function run(action='comment_status',body:Record<string,unknown>={}){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{const d=await request<Snapshot>(action,body);if(!Array.isArray(d.settings)||!Array.isArray(d.receipts))throw Error('Komentar belum tersedia.');setData(d);}
  catch(e){setError(e instanceof Error?e.message:'Komentar belum tersedia.');}
  finally{lock.current=false;setBusy(false);}
 }
 useEffect(()=>{void run();},[]);
 return <section className="panel"><div className="section-head"><h2>Balasan komentar</h2><button type="button" className="btn alt" disabled={busy} onClick={()=>void run()}>Muat ulang</button></div>
 <small>Tinjau komentar baru pada tiga posting terakhir (48 jam). Balasan otomatis hanya untuk apresiasi sederhana; pertanyaan dan komentar sensitif tetap ditinjau. Tidak ada penghapusan otomatis.</small>
 {error&&<p role="alert">{error}</p>}
 {data?.settings.map(s=><div className="automation-event" key={s.provider}><strong>{names[s.provider]??s.provider}</strong>
 <label>Mode<select aria-label={'Mode komentar '+names[s.provider]} value={s.mode} disabled={busy} onChange={e=>void run('comment_save',{provider:s.provider,mode:e.target.value,revision:s.revision})}>
 <option value="off">Nonaktif</option><option value="review">Tinjau tanpa kirim</option><option value="auto" disabled={s.mode!=='auto'&&(s.mode!=='review'||s.check_code!=='ready')}>Balas apresiasi otomatis</option></select></label>
 <small>{status[s.check_code??'']??'Belum diperiksa'}{s.checked_at?' · '+new Date(s.checked_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':''}</small>{s.check_code==='permission_missing'&&<small role="status">Izin komentar yang diperlukan: {[...new Set([...(commentScopes[s.provider]?.read??[]),...(commentScopes[s.provider]?.write??[])])].join(', ')}. {s.provider==='facebook'?'Tambahkan izin pada konfigurasi Facebook Login for Business di Meta Developers, lalu hubungkan ulang Meta di Pengaturan → Integrasi.':'Periksa izin aplikasi di Meta Developers, lalu hubungkan ulang akun di Pengaturan → Integrasi.'} Publikasi rutin tidak berubah.</small>}</div>)}
 {data&&<div className="intelligence-lines" aria-label="Ringkasan komentar terbaru"><div><strong>{data.receipts.filter(r=>r.state==='review'||r.state==='uncertain').length} perlu ditinjau</strong><small>{data.receipts.filter(r=>r.state==='replied').length} dibalas · sampel maksimal 30 komentar terbaru.</small></div></div>}
 <details><summary>Riwayat dan komentar yang perlu ditinjau ({data?.receipts.length??0})</summary>
 {data?.receipts.map(r=><div className="automation-event" key={r.provider+':'+r.comment_id}><strong>{names[r.provider]} · {state[r.state]??r.state}</strong><small>{r.excerpt&&r.reason!=='sensitive'&&!['sensitive','complaint'].includes(reviewIntent(r.excerpt))?r.excerpt:'Isi komentar tidak ditampilkan; periksa platform.'}</small>{reviewSummary(r)&&<small>{reviewSummary(r)}</small>}{r.proposal&&<small>Usulan: {r.proposal}</small>}<small>ID komentar: {r.comment_id}</small></div>)}
 </details></section>;
}
