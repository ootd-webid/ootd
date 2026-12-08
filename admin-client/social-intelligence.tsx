import {useEffect,useState} from 'react';
import {MetaEngagement} from './meta-engagement';
import {SocialOverviewPanel} from './social-overview';
import {requireAdmin} from './auth';
import {number as nf,percentage,sourceLabels,type AnalyticsProduct} from '../lib/studio-analytics';
import {deliveryRate,eligibleEvidence,productCandidates,type SocialReport} from '../lib/social-intelligence';
const labels:Record<string,string>={text:'Narasi',photo:'Foto',multi:'Carousel',reels:'Video/Reels',unknown:'Tidak diketahui',conversation:'Percakapan',education:'Edukasi',interaction:'Interaksi',soft:'Rekomendasi halus',direct:'Rekomendasi langsung'};
const name=(s:string)=>sourceLabels[s]??s;
const fmt=(n:number|null)=>n===null?'—':nf.format(n);
export function SocialIntelligence({start,end,revision,products,source,open}:{start:string;end:string;revision:number;products:AnalyticsProduct[];source:string;open:(id:string)=>void}){
 const [r,setReport]=useState<SocialReport|null>(null),[error,setError]=useState(false),[busy,setBusy]=useState(true);
 useEffect(()=>{let alive=true,inFlight=false;setReport(null);setError(false);setBusy(true);
 const load=async()=>{if(inFlight)return;inFlight=true;try{const c=await requireAdmin();const result=await c.rpc('ootd_social_intelligence_report',{start_on:start,end_on:end});const d=result.data as SocialReport|null;
 if(result.error||!d||(d.overview&&(!Array.isArray(d.overview.native)||!Array.isArray(d.overview.daily)||!d.overview.sync))||!Array.isArray(d.delivery)||!Array.isArray(d.formats)||!Array.isArray(d.referrals)||!Array.isArray(d.threads_evidence))throw Error('invalid');
 if(alive){setReport(d);setError(false);}}catch{if(alive)setError(true);}finally{inFlight=false;if(alive)setBusy(false);}};
 void load();const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load();},60000);return()=>{alive=false;window.clearInterval(timer);};},[start,end,revision]);
 const current=r?.start_on===start&&r.end_on===end?r:null;
 const candidates=productCandidates(products),evidence=current?.threads_evidence??[],hours=eligibleEvidence(evidence,'hour'),styles=eligibleEvidence(evidence,'style'),topics=eligibleEvidence(evidence,'topic');
 return <section className="panel" aria-label="Social Intelligence"><div className="analytics-heading"><div><h2>Social Intelligence</h2><p>Performa Facebook, Instagram, Threads dan trafik situs dalam satu laporan.</p></div></div>
 {busy&&<p role="status">Memuat performa sosial…</p>}{error&&<p role="status">Data sosial belum dapat dimuat. {current?'Menampilkan data terakhir.':'Gunakan Muat ulang.'}</p>}
 {current&&<><p className="analytics-footnote">Seluruh kanal sosial · periode sesuai filter tanggal. Filter kanal situs tidak membatasi tabel sosial. Data publikasi dihitung berdasarkan jadwal WIB; bukan jangkauan atau impresi.</p>
 <SocialOverviewPanel report={current}/>
 <details className="analytics-daily"><summary>Rincian publikasi dan trafik</summary><div className="analytics-table-scroll" tabIndex={0} role="region" aria-label="Performa publikasi lintas platform"><table><thead><tr><th>Platform</th><th>Terbit</th><th>Gagal</th><th>Belum pasti</th><th>Dibatalkan</th><th>Proses</th><th>Keberhasilan</th></tr></thead><tbody>{current.delivery.map(d=><tr key={d.platform}><th scope="row">{name(d.platform)}</th><td>{fmt(d.published)}</td><td>{fmt(d.failed)}</td><td>{fmt(d.uncertain)}</td><td>{fmt(d.cancelled)}</td><td>{fmt(d.pending)}</td><td>{deliveryRate(d)===null?'—':percentage(deliveryRate(d)!)}</td></tr>)}</tbody></table></div>
 <p className="analytics-footnote">Keberhasilan = terbit / (terbit + gagal + belum pasti). Tidak termasuk pembatalan, proses atau jadwal tanpa catatan publikasi.</p>
 <div className="analytics-table-scroll" tabIndex={0} role="region" aria-label="Trafik dari media sosial"><table><thead><tr><th>Rujukan situs</th><th>Tampilan</th><th>Tampilan produk</th><th>Klik marketplace</th></tr></thead><tbody>{current.referrals.map(d=><tr key={d.platform}><th scope="row">{name(d.platform)}</th><td>{fmt(d.views)}</td><td>{fmt(d.product_views)}</td><td>{fmt(d.clicks)}</td></tr>)}</tbody></table></div><p className="analytics-footnote">Trafik teragregasi menurut sumber; bukan atribusi per postingan, transaksi, atau komisi.</p></details>
 <details className="analytics-daily"><summary>Rincian format konten</summary><div className="analytics-table-scroll" tabIndex={0} role="region" aria-label="Format konten"><table><thead><tr><th>Platform · format</th><th>Terbit</th><th>Gagal</th><th>Belum pasti</th></tr></thead><tbody>{current.formats.map(d=><tr key={d.platform+':'+d.kind}><th scope="row">{name(d.platform)} · {labels[d.kind]??d.kind}</th><td>{fmt(d.published)}</td><td>{fmt(d.failed)}</td><td>{fmt(d.uncertain)}</td></tr>)}</tbody></table></div></details>
 <MetaEngagement start={start} end={end}/>
 <h3>Eksperimen Threads</h3><p className="analytics-footnote">Sampel posting otomatis dengan pengukuran hari pertama, jendela 30 hari terakhir (terpisah dari filter tanggal). Minimal 5 sampel per kelompok; perbandingan deskriptif, bukan sebab-akibat.</p>
 <ul><li>{hours.length>=2?'Uji jam '+hours[0].label+' (rata-rata '+fmt(hours[0].avg_views)+' tampilan, '+hours[0].samples+' sampel).':'Belum cukup sampel pembanding untuk menyarankan perubahan jam.'}</li><li>{styles.length>=2?'Uji gaya '+(labels[styles[0].label]??styles[0].label)+' ('+styles[0].samples+' sampel).':'Belum cukup sampel pembanding untuk mengubah gaya narasi.'}</li><li>{topics.length>=2?'Eksplorasi topik '+topics[0].label+'.':'Belum cukup bukti untuk memprioritaskan topik atau hashtag tertentu.'}</li></ul>
 <details className="analytics-daily"><summary>Lihat sampel jam dan gaya</summary><div className="analytics-table-scroll" tabIndex={0} role="region" aria-label="Sampel Threads"><table><thead><tr><th>Kelompok</th><th>Sampel</th><th>Rerata tampilan</th><th>Interaksi/100 tampilan</th></tr></thead><tbody>{evidence.filter(x=>x.dimension==='hour'||x.dimension==='style').map(x=><tr key={x.dimension+':'+x.label}><th scope="row">{labels[x.label]??x.label}</th><td>{fmt(x.samples)}</td><td>{fmt(x.avg_views)}</td><td>{fmt(x.interactions_per_100_views)}</td></tr>)}</tbody></table></div></details>
 <p className="analytics-footnote">Sampel engagement Meta di atas tidak setara dengan tayangan situs atau pengukuran hari pertama Threads; jangan membandingkan keduanya secara langsung.</p></>}
 <h3>Kandidat produk untuk eksperimen</h3><p className="analytics-footnote">Trafik situs pada periode terpilih · {source?name(source):'semua kanal'}. Minimal 20 tampilan detail dan 3 klik, produk aktif saja. Bukan bukti penjualan; rotasi katalog tetap berjalan.</p>
 {candidates.length?<ul>{candidates.map(p=><li key={p.id}><button className="btn alt" type="button" onClick={()=>open(p.id)}>{p.name}</button> · {fmt(p.views)} tampilan · {fmt(p.clicks)} klik</li>)}</ul>:<p className="muted">Belum cukup bukti untuk memilih produk unggulan.</p>}
 <small>Rekomendasi bersifat tinjauan pemilik, tidak mengubah jadwal atau antrean secara otomatis.</small>
 </section>;
}
