import {businessPriorities,categoryOpportunities} from '../lib/business-priorities';
import {number as nf,sourceLabels,type AnalyticsReport} from '../lib/studio-analytics';
const labels={review:'Tinjau produk',promote:'Uji promosi',explore:'Uji eksposur'};
export function BusinessPriorities({report,open,stale}:{report:AnalyticsReport;open:(id:string)=>void;stale:boolean}){
 const actions=stale?[]:businessPriorities(report),categories=stale?[]:categoryOpportunities(report);
 return <section className="panel" aria-label="Prioritas bisnis"><div className="analytics-heading"><div><h2>Prioritas bisnis</h2><p>Langkah berikutnya berdasarkan data katalog · {report.source?sourceLabels[report.source]??report.source:'Semua kanal'}</p></div></div>
 {stale?<p role="status">Statistik belum diperbarui. Saran ditahan sampai laporan tersedia kembali.</p>:<>
 <p className="analytics-footnote">{report.start_on} – {report.end_on} · peristiwa tampilan dan klik, bukan transaksi. {report.product_count>report.products.length?'Rincian produk terbatas; pembanding hanya mencakup baris yang tersedia.':''}</p>
 {actions.length?<div className="intelligence-lines">{actions.map(a=><div key={a.product.id}><strong>{labels[a.kind]} · {a.product.name}</strong><small>{nf.format(a.product.views)} tampilan · {nf.format(a.product.clicks)} klik{a.rate!==null?' · '+nf.format(Math.round(a.rate*10)/10)+' klik/100 tampilan':''}{a.baseline!==null?' · pembanding kategori '+nf.format(Math.round(a.baseline*10)/10):''}</small><small>{a.reason}</small><button className="btn alt" type="button" onClick={()=>open(a.product.id)}>Buka produk</button></div>)}</div>:<p className="muted">Belum cukup bukti untuk menentukan prioritas produk. Pertahankan rotasi yang ada.</p>}
 <details className="intelligence-detail"><summary>Peluang kategori &amp; Journal</summary>{categories.length?<div className="intelligence-lines">{categories.map(c=><div key={c.name}><strong>{c.name}</strong><small>{nf.format(c.views)} tampilan · {nf.format(c.clicks)} klik</small><small>{c.organic?'Ada aktivitas dari rujukan Google; pertimbangkan artikel atau koleksi yang relevan.':'Pertimbangkan artikel atau koleksi tematik. Gunakan filter Google untuk melihat aktivitas pencarian.'}</small></div>)}</div>:<p>Belum ada kategori aktif dengan sedikitnya 50 tampilan dan 5 klik.</p>}<small>Aktivitas rujukan Google bukan volume kata kunci atau jaminan peringkat pencarian.</small></details>
 <small className="muted">Saran tidak mengubah kalender, draf atau publikasi. Perbandingan kategori memerlukan sedikitnya dua produk pembanding dan 100 tampilan gabungan.</small>
 </>}
 </section>;
}
