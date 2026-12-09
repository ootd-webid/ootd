import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';
import {Icon} from './studio-icons';
import {isOpsReport,channelNames,kindNames,deliveryNames,detailNames,actionText,type OpsReport,type OpsRow} from '../lib/studio-operations';
import './studio-operations.css';
const nf=new Intl.NumberFormat('id-ID');
const date=(s:string)=>new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short'});
const time=(s:string)=>new Date(s).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'});
const detail=(s:string)=>detailNames[s]??s.replaceAll('_',' ');
function Slot({row,full=false}:{row:OpsRow;full?:boolean}){
 return <div className="ops-slot"><time dateTime={row.slot}>{full?date(row.slot):time(row.slot)}</time><div><strong>{row.title}</strong><small>{channelNames[row.channel]} · {kindNames[row.kind]??row.kind}{row.stage?' · Rencana '+row.stage.toUpperCase():''}</small><div className="ops-detail">{row.story!=='not_applicable'&&<small>Story: {detail(row.story)}</small>}{row.comment_status!=='not_applicable'&&<small>Komentar: {detail(row.comment_status)}</small>}{row.audio!=='not_applicable'&&<small>Audio: {detail(row.audio)}</small>}</div>{full&&<small>{actionText(row)}</small>}</div><span className="studio-state" data-state={row.delivery}>{deliveryNames[row.delivery]}</span></div>;
}
export function StudioOperations({day,mode,calendar}:{day:string;mode:'overview'|'calendar';calendar?:()=>void}){
 const [report,setReport]=useState<OpsReport|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[revision,reload]=useState(0),[filter,setFilter]=useState('all'),[limit,setLimit]=useState(12);
 useEffect(()=>{let alive=true,inFlight=false;setReport(null);setError('');setLimit(12);const load=async()=>{if(inFlight)return;inFlight=true;if(alive)setBusy(true);try{
 const c=await requireAdmin();const r=await c.rpc('ootd_studio_operations_day',{day_value:day});
 if(r.error){if(['PGRST202','42883'].includes(r.error.code))throw Error('Monitoring tambahan belum diaktifkan di produksi.');throw Error('Laporan operasional belum dapat dimuat.');}
 if(!isOpsReport(r.data,day))throw Error('Laporan tidak lengkap.');if(alive){setReport(r.data);setError('');}
 }catch(e){if(alive)setError(e instanceof Error?e.message:'Laporan tidak tersedia.');}finally{inFlight=false;if(alive)setBusy(false);}};
 void load();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load();},60000);
 return()=>{alive=false;window.clearInterval(timer);};},[day,revision]);
 const r=report?.day===day?report:null,rows=r?.rows.filter(x=>filter==='all'||x.channel===filter)??[];
 return <section className="panel studio-operations" aria-label={mode==='overview'?'Pusat tindakan':'Monitor jadwal'}><div className="analytics-heading"><div><h2>{mode==='overview'?'Pusat tindakan':'Monitor jadwal'}</h2><p>{mode==='overview'?'Prioritas pemeriksaan · 7 hari terakhir dan 24 jam ke depan':'Status konten per tanggal · WIB'}</p></div><button className="btn alt" type="button" disabled={busy} onClick={()=>reload(n=>n+1)}><Icon name="refresh"/>Perbarui monitor</button></div>
 {busy&&!r&&<p role="status">Memuat monitor…</p>}{error&&<p role="status">{error}{r?' Data terakhir tetap ditampilkan.':''}</p>}
 {r&&<><div className="ops-totals"><div><small>Slot tercatat</small><strong>{nf.format(r.totals.total)}</strong></div><div><small>Terbit terkonfirmasi</small><strong>{nf.format(r.totals.published)}</strong></div><div><small>Perlu cek</small><strong>{nf.format(r.totals.attention)}</strong></div></div>
 {mode==='overview'?<>{!r.attention.length?<p className="muted">Tidak ada status bermasalah pada receipt yang diperiksa. Slot tanpa draf dan kesiapan media diperiksa di bagian Kesiapan publikasi.</p>:<><div className="ops-list">{r.attention.slice(0,5).map(x=><Slot key={x.channel+':'+x.id} row={x} full/>)}</div>{r.attention.length>5&&<details><summary>Masalah lainnya ({r.attention.length-5})</summary>{r.attention.slice(5).map(x=><Slot key={x.channel+':'+x.id} row={x} full/>)}</details>}</>}{calendar&&<button className="btn alt" type="button" onClick={calendar}>Buka monitor kalender</button>}</>:<>
 <div className="analytics-presets" role="group" aria-label="Kanal monitor">{['all',...Object.keys(channelNames)].map(c=><button key={c} type="button" aria-pressed={filter===c} onClick={()=>{setFilter(c);setLimit(12);}}>{c==='all'?'Semua':channelNames[c]}</button>)}</div>
 {!rows.length?<p className="muted">Belum ada catatan konten untuk pilihan ini.</p>:<div className="ops-list">{rows.slice(0,limit).map(x=><Slot key={x.channel+':'+x.id} row={x}/>)}</div>}
 {rows.length>limit&&<button type="button" className="btn alt" onClick={()=>setLimit(n=>n+20)}>Tampilkan lebih banyak jadwal</button>}{r.totals.total>r.rows.length&&<small>Rincian dibatasi 200 slot; ringkasan mencakup semua catatan.</small>}</>}
 <small className="muted">Diperbarui {date(r.as_of)} WIB. Status rencana dan receipt tidak membuktikan kualitas caption, jangkauan atau penjualan. Slot tanpa draf tidak termasuk hitungan ini.</small></>}
 </section>;
}
