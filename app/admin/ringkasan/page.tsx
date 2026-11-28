import Link from 'next/link';
import {requireAdmin} from '../../../lib/admin-auth';
import {dailySeries,metricsPeriod} from '../../../lib/admin-ui';
type Metrics={clicks:number;visits:number;daily:{event_date:string;total:number}[];top:{name:string;total:number}[];sources:{source:string;total:number}[]};
const num=(n:number)=>n.toLocaleString('id-ID');
export default async function Page({searchParams}:{searchParams:Promise<{hari?:string}>}) {
  const {sb}=await requireAdmin();
  const days=metricsPeriod((await searchParams).hari);
  const [metrics,active,stale,soldout]=await Promise.all([
    sb.rpc('ootd_admin_metrics',{days}),
    sb.from('products').select('id,categories!inner(id)',{count:'exact',head:true}).eq('status','active').is('deleted_at',null).eq('categories.is_visible',true),
    sb.from('products').select('id,name').is('deleted_at',null).eq('status','active').or('price_checked_at.is.null,price_checked_at.lt.'+new Date(Date.now()-14*86400000).toISOString()).order('price_checked_at',{nullsFirst:true}).limit(5),
    sb.from('products').select('id,name,clicks(count)').is('deleted_at',null).eq('status','soldout').order('name')
  ]);
  if(metrics.error||active.error||stale.error||soldout.error)throw Error('Ringkasan gagal dimuat.');
  const m=metrics.data as Metrics;
  const daily=dailySeries(m.daily,days);
  const max=Math.max(1,...daily.map(d=>d.total));
  const out=soldout.data.map(p=>({id:p.id,name:p.name,count:p.clicks[0]?.count??0})).filter(p=>p.count>0).sort((a,b)=>b.count-a.count).slice(0,5);
  return <><div className="section-head"><h1>Ringkasan</h1><nav className="chips" aria-label="Periode analitik">{[7,30,90].map(d=><Link className="chip" aria-current={d===days?'page':undefined} key={d} href={'?hari='+d}>{d} hari</Link>)}</nav></div>
    <div className="stats dashboard-stats">{[['Klik afiliasi',num(m.clicks)],['Kunjungan',num(m.visits)],['Produk tayang',num(active.count??0)],['Klik per kunjungan',m.visits?(m.clicks/m.visits).toLocaleString('id-ID',{maximumFractionDigits:2}):'—']].map(([label,n])=><section key={label}><strong>{n}</strong><p>{label}</p></section>)}</div>
    <div className="dashboard-grid"><section className="panel dashboard-chart"><div className="section-head"><h2>Klik per hari</h2><Link className="text-link" href={'/admin/pengaturan/ekspor?hari='+days}>Ekspor CSV</Link></div>
      {m.clicks>0?<><div className="daily-chart" aria-hidden="true">{daily.map(d=><div key={d.event_date} className="daily-column" title={d.event_date+': '+d.total+' klik'}><span style={{height:(d.total/max*100)+'%'}}/></div>)}</div><div className="chart-dates"><span>{daily[0].event_date}</span><span>{daily.at(-1)?.event_date}</span></div></>:<p>Belum ada klik pada periode ini.</p>}
      <details><summary>Data harian (UTC)</summary><div className="daily-table">{daily.map(d=><div className="metric-row" key={d.event_date}><span>{d.event_date}</span><meter aria-label={'Klik '+d.event_date} min="0" max={max} value={d.total}/><b>{num(d.total)}</b></div>)}</div></details>
    </section><section className="panel"><h2>Produk terlaris</h2>{m.top.length?<ol className="dashboard-rank">{m.top.map((p,i)=><li key={p.name+'-'+i}><span>{p.name}</span><b>{num(p.total)} klik</b></li>)}</ol>:<p>Belum ada produk yang diklik.</p>}</section>
    <section className="panel"><h2>Sumber trafik</h2>{m.sources.length?<ul className="dashboard-rank">{m.sources.map(s=><li key={s.source}><span>{s.source}</span><b>{num(s.total)} klik</b></li>)}</ul>:<p>Belum ada sumber trafik tercatat.</p>}</section>
    <section className="panel"><h2>Periksa harga</h2>{stale.data.length?<ul className="dashboard-rank">{stale.data.map(p=><li key={p.id}><Link className="text-link" href={'/admin/produk/'+p.id}>{p.name}</Link></li>)}</ul>:<p>Semua harga produk tayang sudah diperiksa.</p>}<Link className="text-link" href="/admin/produk">Kelola produk</Link></section>
    <section className="panel"><h2>Stok habis dengan klik</h2>{out.length?<ul className="dashboard-rank">{out.map(p=><li key={p.id}><Link className="text-link" href={'/admin/produk/'+p.id}>{p.name}</Link><b>{num(p.count)} klik total</b></li>)}</ul>:<p>Tidak ada produk habis yang tercatat memiliki klik.</p>}</section>
    <section className="panel"><h2>Aksi cepat</h2><div className="chips"><Link className="btn" href="/admin/produk/baru">Tambah produk</Link><Link className="btn alt" href="/admin/outfit-set?edit=baru">Buat outfit</Link></div></section></div>
  </>;
}
