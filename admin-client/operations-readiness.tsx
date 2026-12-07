import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';
type Channel={channel:string;expected:number;ready:number;pending:number;missing:number};
type Report={as_of:string;horizon_hours:number;channels:Channel[];attention:{channel:string;slot:string;kind:string;origin:string;state:string}[];comments_7d:{channel:string;hashtag_or_legacy:number;hashtag_uncertain:number;link_published:number;link_uncertain:number}[];media_jobs:{purpose:string;state:string;total:number}[]};
const names:Record<string,string>={facebook:'Facebook',instagram:'Instagram',threads:'Threads',journal:'Journal',reels:'Reels',photo:'Foto',text:'Narasi',article:'Artikel',auto:'Strategi',feed:'Foto feed',threads_video:'Video Threads'};
const name=(s:string)=>names[s]??s;
const nf=new Intl.NumberFormat('id-ID');
const time=(s:string)=>new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short'});
export function OperationsReadiness({revision}:{revision:number}){
 const [report,setReport]=useState<Report|null>(null),[error,setError]=useState(false),[busy,setBusy]=useState(true);
 useEffect(()=>{let alive=true,inFlight=false;const load=async()=>{if(inFlight)return;inFlight=true;try{const c=await requireAdmin(),r=await c.rpc('ootd_operations_readiness_report');const d=r.data as Report|null;if(r.error||!d||!Array.isArray(d.channels)||!Array.isArray(d.attention)||!Array.isArray(d.comments_7d)||!Array.isArray(d.media_jobs))throw Error('invalid');if(alive){setReport(d);setError(false);}}catch{if(alive)setError(true);}finally{inFlight=false;if(alive)setBusy(false);}};void load();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load();},60000);return()=>{alive=false;window.clearInterval(timer);};},[revision]);
 const total=report?.channels.reduce((a,c)=>a+c.expected,0)??0,ready=report?.channels.reduce((a,c)=>a+c.ready,0)??0;
 return <div className="intelligence-detail" aria-label="Kesiapan publikasi 72 jam"><h3>Kesiapan publikasi · 72 jam</h3>{busy&&<p role="status">Memuat kesiapan…</p>}{error&&<p role="status">Laporan kesiapan belum dapat dimuat. {report?'Menampilkan data terakhir.':''}</p>}{report&&<>
 <small className="muted">{nf.format(ready)}/{nf.format(total)} slot siap · {time(report.as_of)} WIB. Kesiapan draf dan aset, bukan jaminan publikasi.</small>
 <div className="intelligence-lines">{report.channels.map(c=><div key={c.channel}><strong>{name(c.channel)}</strong><small>{c.ready}/{c.expected} siap · {c.pending} belum siap · {c.missing} tanpa draf</small><progress aria-label={name(c.channel)+' slot siap'} max={Math.max(1,c.expected)} value={c.ready}/></div>)}</div>
 {report.attention.length>0&&<details><summary>Slot perlu perhatian ({report.attention.length})</summary><div className="intelligence-lines">{report.attention.map(s=><div key={[s.channel,s.slot,s.origin,s.kind].join(':')}><strong>{name(s.channel)} · {name(s.kind)}</strong><small>{time(s.slot)} WIB · {s.state==='missing'?'Tanpa draf':'Draf/aset belum siap'}</small></div>)}</div></details>}
 <details><summary>Antrean media</summary><div className="intelligence-lines">{report.media_jobs.map(j=><div key={j.purpose+':'+j.state}><strong>{name(j.purpose)}</strong><small>{j.state} · {nf.format(j.total)}</small></div>)}</div><small className="muted">Mencakup cache seluruh katalog, tidak hanya slot 72 jam.</small></details>
 <details><summary>Receipt komentar · 7 hari</summary><div className="intelligence-lines">{report.comments_7d.map(c=><div key={c.channel}><strong>{name(c.channel)}</strong><small>Link {c.link_published} terkonfirmasi · {c.link_uncertain} belum pasti; hashtag/komentar lama {c.hashtag_or_legacy} terkonfirmasi · {c.hashtag_uncertain} belum pasti.</small></div>)}</div><small className="muted">Receipt lama tidak dianggap dua komentar. Pengiriman belum pasti tidak diulang otomatis.</small></details>
 </>}</div>;
}
