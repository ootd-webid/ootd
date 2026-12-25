import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';
import {number as nf} from '../lib/studio-analytics';
import {channelNames,kindNames,count} from '../lib/studio-operations';
type Row={channel:string;kind:string;stage:string;angle:string;linked:number;samples:number;average:number|null};
export function FunnelEvidence({start,end,revision}:{start:string;end:string;revision:number}){
 const [open,setOpen]=useState(false),[rows,setRows]=useState<Row[]|null>(null),[error,setError]=useState(false);
 useEffect(()=>{if(!open)return;let active=true;setRows(null);setError(false);
 void(async()=>{const c=await requireAdmin();const r=await c.rpc('ootd_funnel_evidence_report',{start_on:start,end_on:end});const d=r.data;
 if(r.error||d?.start_on!==start||d.end_on!==end||!Array.isArray(d.rows)||!d.rows.every((x:Row)=>x&&['facebook','instagram','threads'].includes(x.channel)&&typeof x.kind==='string'&&['tofu','mofu','bofu'].includes(x.stage)&&typeof x.angle==='string'&&count(x.linked)&&count(x.samples)&&x.samples<=x.linked&&(x.average===null||(typeof x.average==='number'&&Number.isFinite(x.average)&&x.average>=0))))throw Error('evidence');
 if(active)setRows(d.rows);})().catch(()=>{if(active)setError(true);});return()=>{active=false;};},[open,start,end,revision]);
 return <details className="intelligence-detail" onToggle={e=>setOpen(e.currentTarget.open)}><summary>Bukti performa konten hasil regenerasi</summary><p className="analytics-footnote">Hanya kandidat yang diterapkan, caption tetap sama, dan receipt publikasi cocok. Tahap dan sudut berasal dari rencana terkait. Meta: reaksi + komentar pada 24–28 jam. Threads: tampilan hari pertama. Jangan membandingkan metrik antarplatform.</p>
 {open&&(error?<p role="status">Laporan bukti belum tersedia.</p>:rows===null?<p role="status">Memuat bukti…</p>:!rows.length?<p className="muted">Belum ada konten yang memenuhi persyaratan atribusi dan receipt. Tidak ada penilaian dari data kosong.</p>:<div className="analytics-table-scroll" tabIndex={0} role="region" aria-label="Bukti konten terhubung"><table><thead><tr><th>Kanal / format</th><th>Rencana</th><th>Sampel terukur</th><th>Rata-rata</th></tr></thead><tbody>{rows.map(x=><tr key={[x.channel,x.kind,x.stage,x.angle].join(':')}><th scope="row">{channelNames[x.channel]} · {kindNames[x.kind]??x.kind}</th><td>{x.stage.toUpperCase()} · {x.angle.replaceAll('_',' ')}</td><td>{nf.format(x.samples)}/{nf.format(x.linked)}</td><td>{x.samples<5?'Belum cukup sampel':x.average===null?'—':nf.format(x.average)}</td></tr>)}</tbody></table></div>)}
 <small className="muted">Minimal lima sampel per kelompok untuk menampilkan rata-rata. Tidak menunjukkan efek sebab-akibat, penjualan, atau performa seluruh konten.</small></details>;
}
