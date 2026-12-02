import {useRef,useState} from 'react';
import {requireAdmin} from './auth';
type Job={id:string;state:string;preview?:string|null;error_code?:string|null};
export function AiCover({id,onApplied,disabled=false}:{id:string;onApplied:()=>void;disabled?:boolean}){
 const jobId=useRef<string|null>(null),lock=useRef(false);const [job,setJob]=useState<Job|null>(null),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false),[message,setMessage]=useState('');
 async function run(action:string){
 if(lock.current)return;lock.current=true;setBusy(true);setConfirm(false);setMessage('');
 try{if(!jobId.current)jobId.current=crypto.randomUUID();const sb=await requireAdmin();const {data}=await sb.auth.getSession();if(!data.session)throw Error('Sesi berakhir.');
 const req=async(action:string)=>{const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-cover',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+data.session!.access_token,'Content-Type':'application/json'},body:JSON.stringify({action,product_id:id,job_id:jobId.current}),signal:AbortSignal.timeout(120000)});const v=await r.json();if(!r.ok)throw Error(v.error||'Cover belum tersedia.');return v.job as Job|null;};
 let next=await req(action);setJob(next);if(next?.state==='generated'&&action==='generate'){next=await req('process');setJob(next);}
 if(next?.state==='published'){setMessage('Foto utama AI diterapkan.');onApplied();}else if(next?.state==='failed')setMessage('Cover tidak diterapkan: '+(next.error_code??'Periksa hasil.'));else if(!next)setMessage('Job belum ditemukan.');
 }catch(e){setMessage(e instanceof Error?e.message:'Periksa status job.');}finally{lock.current=false;setBusy(false);}
 }
 return <section className="panel"><div className="section-head"><h2>Foto utama AI</h2><small>Soft Luxury</small></div><p className="muted">GPT Image membuat satu visual baru dari foto asli pertama. Foto asli dipertahankan. API gambar berbayar.</p>
 {job?.preview&&<img src={job.preview} alt="Pratinjau cover AI" style={{width:'100%',maxWidth:220,borderRadius:10}}/>}
 {confirm?<div className="automation-confirm"><p>Buat satu foto AI? Biaya gambar dikenakan oleh OpenAI.</p><div className="chips"><button type="button" className="btn" disabled={busy||disabled} onClick={()=>void run('generate')}>Buat satu foto</button><button type="button" className="btn alt" onClick={()=>setConfirm(false)}>Batal</button></div></div>:!jobId.current?<button type="button" className="btn alt" disabled={busy||disabled} onClick={()=>setConfirm(true)}>Buat cover AI</button>:<div className="chips">{job?.state==='generated'&&<button type="button" className="btn alt" disabled={busy} onClick={()=>void run('process')}>Siapkan cover</button>}{job?.state==='ready'&&<button type="button" className="btn" disabled={busy||disabled} onClick={()=>void run('apply')}>Jadikan foto pertama</button>}<button type="button" className="btn alt" disabled={busy} onClick={()=>void run('status')}>Periksa status</button></div>}
 {busy&&<p role="status">Memproses foto AI…</p>}{message&&<p role="status">{message}</p>}</section>;
}
