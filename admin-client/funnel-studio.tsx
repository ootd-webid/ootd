import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';
import {Icon} from './studio-icons';
import {funnelChannels,funnelStages,funnelLabels,funnelChannelLabels,targetProblem,mixFor,mixShare,isFunnelReport,type FunnelMix,type FunnelTarget,type FunnelChannel,type FunnelReport} from '../lib/studio-funnel';
import {number as nf,percentage} from '../lib/studio-analytics';
import './funnel-studio.css';
import {FunnelEvidence} from './funnel-evidence';

function MixBar({mix,label}:{mix:FunnelMix;label:string}){
 const total=mix.tofu+mix.mofu+mix.bofu;
 return <div className="funnel-mix"><small>{label} · {total?nf.format(total):'Belum ada data'}</small><div className="funnel-track" aria-label={label+': '+funnelStages.map(s=>s.toUpperCase()+' '+mix[s]).join(', ')} role="img">{funnelStages.map(s=><span key={s} data-stage={s} style={{width:(mixShare(mix,s)??0)+'%'}}/>)}</div><div className="funnel-mix-label">{funnelStages.map(s=><span key={s}>{s.toUpperCase()} {total?percentage(mixShare(mix,s)!):'—'}</span>)}</div></div>;
}
function TargetEditor({target,saved}:{target:FunnelTarget;saved:()=>void}){
 const [draft,setDraft]=useState<FunnelMix>({tofu:target.tofu,mofu:target.mofu,bofu:target.bofu}),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[confirm,setConfirm]=useState(false);
 const error=targetProblem(target.channel,draft),dirty=funnelStages.some(s=>draft[s]!==target[s]);
 async function save(){if(busy||error||!dirty)return;setBusy(true);setMessage('');try{
  const c=await requireAdmin();const r=await c.rpc('ootd_funnel_target_save',{channel_value:target.channel,tofu_value:draft.tofu,mofu_value:draft.mofu,bofu_value:draft.bofu,expected_revision:target.revision});
  if(r.error){if(r.error.code==='40001')throw Error('Target sudah berubah di sesi lain. Muat ulang sebelum menyimpan.');throw Error('Target tidak dapat disimpan. Periksa akses Owner dan koneksi.');}
  if(!r.data||r.data.revision!==target.revision+1)throw Error('Penyimpanan belum terkonfirmasi. Muat ulang.');
  saved();
 }catch(e){setMessage(e instanceof Error?e.message:'Gagal menyimpan.');}finally{setBusy(false);setConfirm(false);}}
 return <form className="funnel-editor" onSubmit={e=>{e.preventDefault();if(!error&&dirty)setConfirm(true);}}>
 <div className="funnel-fields">{funnelStages.map(s=><label key={s}>{s.toUpperCase()} (%)<input aria-label={funnelChannelLabels[target.channel]+' '+s.toUpperCase()} type="number" min={s==='mofu'?10:0} max={s==='mofu'?100:90} step="1" required disabled={busy||confirm||(target.channel==='journal'&&s==='bofu')} value={Number.isFinite(draft[s])?draft[s]:''} onChange={e=>{setDraft(d=>({...d,[s]:e.target.value===''?NaN:Number(e.target.value)}));setConfirm(false);}}/></label>)}</div>
 <small role={error?'alert':undefined}>{error||'Total 100% · hanya untuk rencana baru'}</small>
 {message&&<p role="alert">{message}</p>}{confirm?<div className="funnel-confirm"><p>Ubah target {funnelChannelLabels[target.channel]}? Jadwal dan rencana tersimpan tidak berubah.</p><button type="button" className="btn alt" disabled={busy} onClick={()=>setConfirm(false)}>Batal</button><button type="button" className="btn" disabled={busy} onClick={()=>void save()}>{busy?'Menyimpan…':'Konfirmasi'}</button></div>:<button className="btn alt" disabled={!dirty||!!error||busy}>Simpan target</button>}
 </form>;
}
export function FunnelStudio({start,end,revision}:{start:string;end:string;revision:number}){
 const [report,setReport]=useState<FunnelReport|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[reload,setReload]=useState(0),[channel,setChannel]=useState<FunnelChannel>('facebook'),[saved,setSaved]=useState(false);
 useEffect(()=>{let active=true;setReport(null);setError('');setBusy(true);
 void(async()=>{const c=await requireAdmin();const r=await c.rpc('ootd_funnel_report',{start_on:start,end_on:end});if(r.error){if(['PGRST202','42883'].includes(r.error.code))throw Error('Funnel P1/P2 belum diaktifkan di produksi.');throw Error('Laporan funnel belum dapat dimuat.');}if(!isFunnelReport(r.data,start,end))throw Error('Data funnel tidak lengkap.');if(active)setReport(r.data);})().catch(e=>{if(active)setError(e instanceof Error?e.message:'Laporan tidak tersedia.');}).finally(()=>{if(active)setBusy(false);});
 return()=>{active=false;};},[start,end,revision,reload]);
 const r=report?.start_on===start&&report.end_on===end?report:null,t=r?.targets.find(x=>x.channel===channel),rows=r?.stages.filter(x=>x.channel===channel)??[];
 const total=rows.reduce((n,x)=>n+x.planned,0),confirmed=rows.reduce((n,x)=>n+x.confirmed_slots,0);
 const states=['queued','generating','candidate','applied','failed','cancelled'] as const;
 const stateLabel={queued:'Antrean',generating:'Generate',candidate:'Kandidat',applied:'Diterapkan',failed:'Gagal',cancelled:'Dibatalkan'};
 return <section className="panel funnel-studio" aria-label="Strategi funnel"><div className="analytics-heading"><div><h2>Strategi konten</h2><p>Komposisi funnel dan kesiapan draf</p></div><button type="button" className="btn alt" disabled={busy} onClick={()=>{setSaved(false);setReload(n=>n+1);}}><Icon name="refresh"/>Muat ulang strategi</button></div>
 {busy&&<p role="status">Memuat strategi…</p>}{error&&<p role="status">{error}</p>}{saved&&r&&<p role="status">Target terbaru tersimpan.</p>}
 {r&&t&&<><div className="analytics-presets" role="group" aria-label="Platform funnel">{funnelChannels.map(c=><button key={c} type="button" aria-pressed={channel===c} onClick={()=>setChannel(c)}>{funnelChannelLabels[c]}</button>)}</div>
 <div className="funnel-legend">{funnelStages.map(s=><span key={s}><i data-stage={s}/>{funnelLabels[s]}</span>)}</div>
 <div className="funnel-bars"><MixBar mix={t} label="Target (%)"/><MixBar mix={mixFor(r.stages,channel)} label="Rencana periode"/><MixBar mix={mixFor(r.upcoming,channel)} label="Rencana 72 jam ke depan"/></div>
 <div className="analytics-secondary"><div><span>Slot berencana</span><strong>{nf.format(total)}</strong><small>Periode terpilih</small></div><div><span>Slot dengan bukti terbit</span><strong>{nf.format(confirmed)}</strong><small>Bukan bukti tahap aktual pada caption</small></div><div><span>Slot mendatang</span><strong>{nf.format(rows.reduce((n,x)=>n+x.future_slots,0))}</strong><small>Dalam periode terpilih</small></div></div>
 <details><summary>Atur target {funnelChannelLabels[channel]}</summary><TargetEditor key={channel+':'+t.revision} target={t} saved={()=>{setSaved(true);setReload(n=>n+1);}}/></details>
 <p className="analytics-footnote">Target adalah preferensi, bukan kuota pasti. Jenis slot yang sudah dijadwalkan membatasi tahap; maksimum dua BOFU berturut-turut tetap berlaku. Rencana lama tidak diubah.</p>
 <details><summary>Regenerasi draf · periode terpilih</summary><div className="analytics-table-scroll" tabIndex={0} role="region" aria-label="Status regenerasi"><table><thead><tr><th>Jenis</th>{states.map(s=><th key={s}>{stateLabel[s]}</th>)}</tr></thead><tbody>{(['commercial','threads','editorial','journal'] as const).map(kind=><tr key={kind}><th scope="row">{{commercial:'Produk',threads:'Threads',editorial:'Editorial',journal:'Journal'}[kind]}</th>{states.map(s=><td key={s}>{nf.format(r.refresh.filter(x=>x.kind===kind&&x.state===s).reduce((n,x)=>n+x.total,0))}</td>)}</tr>)}</tbody></table></div><p className="analytics-footnote">Kandidat belum diterapkan. Media siap: {nf.format(r.refresh.filter(x=>x.state==='candidate'&&x.media_state==='ready').reduce((n,x)=>n+x.total,0))} kandidat. Gagal/dibatalkan mempertahankan konten lama.</p></details>
 <FunnelEvidence start={start} end={end} revision={revision+reload}/>
 <small className="muted">Data strategi seluruh kanal, terpisah dari filter sumber trafik. Tidak mengukur penjualan, konversi, atau pengaruh funnel pada engagement. Diperbarui {new Date(r.as_of).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB.</small></>}
 </section>;
}
