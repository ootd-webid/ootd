import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';
import {datePlus,todayWib} from '../supabase/functions/ootd-social/calendar';

type Proposal={before_time:string;after_time:string;kind:'photo'|'text';base_samples:number;new_samples:number;base_mean:number;new_mean:number};
type Evidence={revision:number;proposals:Proposal[]};
export function ThreadsTimeApproval({date:initialDate,revision,onApproved}:{date:string;revision:number|null;onApproved:()=>void}){
 const minDate=datePlus(todayWib(),2),maxDate=datePlus(todayWib(),30);
 const [date,setDate]=useState(()=>initialDate>=minDate&&initialDate<=maxDate?initialDate:minDate);
 const [report,setReport]=useState<{date:string;value:Evidence}|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0);
 const [skipped,setSkipped]=useState<string[]>([]);
 useEffect(()=>{
  let active=true;
  setReport(null);
  if(revision===null)return;
  void (async()=>{
   const client=await requireAdmin();
   const {data,error}=await client.rpc('ootd_threads_time_recommendations',{target_date:date});
   if(error||!data||!Array.isArray(data.proposals))throw Error('evidence_unavailable');
   if(active)setReport({date,value:data as Evidence});
  })().catch(()=>{if(active)setMessage('Rekomendasi Threads belum tersedia.');});
  return()=>{active=false;};
 },[date,revision,refresh]);
 async function approve(item:Proposal){
  if(busy||!report||report.date!==date)return;
  setBusy(true);setMessage('');
  try{
   const client=await requireAdmin();
   const {data,error}=await client.rpc('ootd_approve_threads_time',{target_date:date,before_time:item.before_time,after_time:item.after_time,expected:report.value.revision});
   if(error||data!==true)throw Error('approval_failed');
   setReport(null);setMessage('Jam Threads disetujui untuk '+date+'.');onApproved();
  }catch{setMessage('Rekomendasi berubah atau jadwal sudah diproses. Periksa kembali.');}
  finally{setBusy(false);setRefresh(v=>v+1);}
 }
 return <section aria-label="Rekomendasi jam Threads"><h3>Rekomendasi jam Threads</h3>
  <label>Tanggal rekomendasi <input type="date" min={minDate} max={maxDate} value={date} disabled={busy} onChange={e=>{if(e.target.value){setMessage('');setDate(e.target.value);}}}/></label>
  <p className="muted">Setiap persetujuan berlaku untuk satu slot pada tanggal ini.</p>
  {message&&<p role="status">{message}</p>}
  {report?.date===date&&report.value.proposals.length===0&&<p className="muted">Belum ada perubahan jam yang memenuhi syarat untuk tanggal ini.</p>}
  {report?.date===date&&report.value.proposals.map(item=>{
   const key=date+'-'+item.before_time+'-'+item.after_time;
   return skipped.includes(key)?null:<div className="automation-event" key={key}>
    <strong>{item.kind==='photo'?'Foto produk':'Narasi'} · {item.before_time} → {item.after_time} WIB</strong>
    <small>{item.base_mean} → {item.new_mean} rata-rata interaksi · {item.base_samples} dan {item.new_samples} sampel.</small>
    <div className="chips"><button type="button" className="btn" disabled={busy} onClick={()=>void approve(item)}>Setujui jam</button><button type="button" className="btn alt" disabled={busy} onClick={()=>setSkipped(list=>[...list,key])}>Lewati</button></div>
   </div>;
  })}
 </section>;
}
