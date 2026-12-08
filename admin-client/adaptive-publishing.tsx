import {useEffect,useRef,useState} from 'react';
import {requireAdmin} from './auth';
import {adaptiveProposals,type AdaptiveHistory} from '../lib/adaptive-publishing';
import type {SocialReport} from '../lib/social-intelligence';
import {datePlus,todayWib,kindNames,channelNames,type Calendar} from '../supabase/functions/ootd-social/calendar';
import {number as nf} from '../lib/studio-analytics';

export function AdaptivePublishing({calendar,date,enabled}:{calendar:Calendar;date:string;enabled:boolean}){
 const [snapshot,setSnapshot]=useState<{report:SocialReport;history:AdaptiveHistory;day:string}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const request=useRef(0);
 useEffect(()=>()=>{request.current++;},[]);
 async function inspect(){
  const seq=++request.current,day=todayWib(),start=datePlus(day,-29);
  setBusy(true);setError(false);setSnapshot(null);
  try{
   const c=await requireAdmin();
   const [s,h]=await Promise.all([c.rpc('ootd_social_intelligence_report',{start_on:start,end_on:day}),c.rpc('ootd_meta_engagement_history',{start_on:start,end_on:day})]);
   const report=s.data as SocialReport|null,history=h.data as AdaptiveHistory|null;
   if(s.error||h.error||!report||!history||report.start_on!==start||report.end_on!==day||!Array.isArray(report.delivery)||!Array.isArray(report.threads_evidence)||!report.overview||!Array.isArray(report.overview.native)||!Array.isArray(report.overview.daily)||!report.overview.sync||!Array.isArray(history.groups))throw Error('invalid');
   if(request.current===seq)setSnapshot({report,history,day});
  }catch{if(request.current===seq)setError(true);}finally{if(request.current===seq)setBusy(false);}
 }
 const today=todayWib(),eligible=enabled&&date>=datePlus(today,2),current=snapshot?.day===today?snapshot:null;
 const proposals=current&&eligible?adaptiveProposals(calendar,date,today,current.report,current.history):[];
 return <section className="panel" aria-label="Simulasi jadwal adaptif"><div className="section-head"><h2>Simulasi jadwal adaptif</h2><button type="button" className="btn alt" disabled={busy||!eligible} onClick={()=>void inspect()}>{busy?'Memeriksa…':'Periksa rekomendasi'}</button></div>
 <p className="muted">Bandingkan jam kalender dengan data 30 hari terakhir. Hanya simulasi satu slot pada tanggal {date}; tidak mengubah jadwal, draf, atau publikasi. Pilih tanggal minimal dua hari ke depan.</p>
 {!eligible&&<p className="muted">Pilih tanggal yang memenuhi syarat dan pastikan jadwal aktif.</p>}
 {error&&<p role="status">Data simulasi belum tersedia. Kalender tidak berubah.</p>}
 {current&&eligible&&<><small className="muted">Minimal 5 sampel usia setara per jam; peningkatan rata-rata minimal 20% dan 1 interaksi. Rekomendasi bukan jaminan hasil.</small>
 {proposals.length?<div className="intelligence-lines">{proposals.map(p=><div key={p.index}><strong>{channelNames[p.before.channel]} · {kindNames[p.before.kind]} · {p.before.time} → {p.after.time} WIB</strong><small>{nf.format(p.means[0])} → {nf.format(p.means[1])} rata-rata interaksi · {p.samples[0]} vs {p.samples[1]} sampel.</small><small>Jika ingin menguji, ubah satu slot secara manual di kalender tanggal ini, cek antrean, lalu simpan pengaturan. Jangan ubah jadwal rutin dari simulasi ini.</small></div>)}</div>:<p className="muted">Belum ada perubahan jam yang memenuhi syarat. Pertahankan kalender saat ini.</p>}</>}
 <small className="muted">Slot otomatis, gabungan platform, Stories, data kurang atau kedaluwarsa, dan benturan jam tidak direkomendasikan. Setiap simulasi berdiri sendiri.</small></section>;
}
