import {useEffect,useRef,useState} from 'react';
import {requireAdmin} from './auth';
import {number as nf} from '../lib/studio-analytics';
type Row={queue_id:string;platform:string;slot:string;published_at:string|null;observed_at:string;reactions:number|null;comments:number|null;state:string};
type Sample={rows:Row[];as_of:string};
const labels:Record<string,string>={facebook_feed:'Facebook · Foto/feed',facebook_reels:'Facebook · Reels',facebook_text:'Facebook · Narasi',instagram_feed:'Instagram · Foto/feed',instagram_reels:'Instagram · Reels'};
const states:Record<string,string>={measured:'Tercatat',partial:'Sebagian',unavailable:'Tidak tersedia',permission_missing:'Izin belum tersedia'};
const time=(s:string)=>new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short'});
const number=(n:number|null)=>n===null?'—':nf.format(n);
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
 </div>;
}
