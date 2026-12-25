import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';
import {adaptiveProposals,type PostingEvidence,type OccupiedSlot} from '../lib/adaptive-publishing';
import {datePlus,todayWib,kindNames,channelNames,type Calendar} from '../supabase/functions/ootd-social/calendar';
import {number as nf} from '../lib/studio-analytics';

type Props={calendar:Calendar;date:string;enabled:boolean;busy:boolean;canApprove:boolean;occupied:OccupiedSlot[]|null;onApprove:(calendar:Calendar)=>Promise<boolean>};
export function AdaptivePublishing({calendar,date,enabled,busy,canApprove,occupied,onApprove}:Props){
 const [evidence,setEvidence]=useState<PostingEvidence|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 const [dismissed,setDismissed]=useState<string[]>([]);
 useEffect(()=>{
  let alive=true;
  void (async()=>{
   const client=await requireAdmin();
   const {data,error}=await client.rpc('ootd_posting_hour_evidence');
   if(error||!data||!Array.isArray(data.groups))throw Error('evidence_unavailable');
   if(alive){setEvidence(data as PostingEvidence);setError(false);}
  })().catch(()=>{if(alive)setError(true);});
  return()=>{alive=false;};
 },[retry]);
 const today=todayWib(),eligible=enabled&&date>=datePlus(today,2);
 const proposals=evidence&&eligible&&occupied!==null&&!error?adaptiveProposals(calendar,date,today,evidence,occupied):[];
 return <section className="panel" aria-label="Rekomendasi jam terbit">
  <div className="section-head"><h2>Rekomendasi jam terbit</h2>{error&&<button type="button" className="btn alt" onClick={()=>{setError(false);setRetry(v=>v+1);}}>Coba lagi</button>}</div>
  <p className="muted">Perbandingan berdasarkan hari, jam WIB, platform, dan format selama 90 hari. Setiap jam perlu minimal 3 posting dengan metrik setelah usia tayang 24–28 jam.</p>
  {error?<p role="status">Data analitik belum tersedia.</p>:!evidence?<p role="status">Memuat analitik…</p>:<>
   <div className="intelligence-lines">{(['facebook','instagram','threads'] as const).map(channel=>{
    const rows=evidence.groups.filter(g=>g.channel===channel),samples=rows.reduce((sum,g)=>sum+g.samples,0);
    return <div key={channel}><strong>{channel==='threads'?'Threads':channelNames[channel]}</strong><small>{samples} posting terukur · {rows.filter(g=>g.samples>=3).length} kelompok hari dan jam dengan sampel cukup.</small></div>;
   })}</div>
   {!eligible?<p className="muted">Pilih tanggal minimal dua hari ke depan pada kalender yang aktif.</p>:!evidence.meta_fresh?<p className="muted">Sinkronisasi Meta perlu diperbarui.</p>:occupied===null?<p className="muted">Menunggu pemeriksaan antrean tanggal ini sebelum menampilkan rekomendasi.</p>:proposals.length===0?<p className="muted">Belum ada rekomendasi yang memenuhi syarat bukti dan keamanan antrean pada tanggal ini. Slot yang sudah memiliki draf tidak dipindahkan.</p>:null}
   {proposals.map(p=>{
    const key=date+'-'+p.index+'-'+p.before.time+'-'+p.after.time;
    if(dismissed.includes(key))return null;
    return <div key={key} className="automation-event">
     <strong>{channelNames[p.before.channel]} · {kindNames[p.before.kind]} · {p.before.time} → {p.after.time} WIB</strong>
     <small>{date} · {nf.format(p.baseline.mean_interactions)} → {nf.format(p.best.mean_interactions)} rata-rata interaksi · {p.baseline.samples} dan {p.best.samples} sampel.</small>
     <div className="chips"><button type="button" className="btn" disabled={busy||!canApprove} onClick={()=>void onApprove(p.calendar)}>Setujui jam</button><button type="button" className="btn alt" disabled={busy} onClick={()=>setDismissed(rows=>[...rows,key])}>Lewati</button></div>
    </div>;
   })}
   {!canApprove&&<p className="muted">Simpan perubahan kalender sebelum menyetujui rekomendasi.</p>}
  </>}
 </section>;
}
