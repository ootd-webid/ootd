import {useId,useState} from 'react';
import {Icon} from './studio-icons';
import {number as nf,percentage,dateLabel,sourceLabels} from '../lib/studio-analytics';
import {deliveryRate,socialChannels,socialTrend,type SocialReport,type SocialChannel,type SocialTrendMetric,type SocialOverview,type NativeMetric} from '../lib/social-intelligence';

const metricLabels:Record<string,string>={views:'Views Threads',likes:'Suka',replies:'Balasan',reposts:'Repost',quotes:'Kutipan',shares:'Bagikan',reactions:'Reaksi',comments:'Komentar'};
const syncLabels:Record<string,string>={ready:'Tersinkron',partial:'Sebagian',syncing:'Sedang sinkron',idle:'Belum berjalan',unavailable:'Tidak tersedia',error:'Gangguan',permission_missing:'Izin kurang'};
const trendLabels:Record<SocialTrendMetric,string>={published:'Terbit',views:'Tampilan situs',clicks:'Klik marketplace'};
const fmt=(n:number|null|undefined)=>n==null?'—':nf.format(n);
const when=(s:string|null|undefined)=>s?new Date(s).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'short',timeStyle:'short'})+' WIB':'Belum tersedia';
function NativeMetricValue({metric,label,eligible}:{metric:NativeMetric|undefined;label:string;eligible:number}){
 return <div className="social-native-metric"><span>{label}</span><strong>{fmt(metric?.total)}</strong><small>{metric?.covered??0}/{eligible} pos terukur</small></div>;
}
function DailyTrend({overview}:{overview:SocialOverview}){
 const [metric,setMetric]=useState<SocialTrendMetric>('published'),[channel,setChannel]=useState<SocialChannel|'all'>('all'),[picked,pick]=useState<number|null>(null);
 const id=useId(),rows=socialTrend(overview.daily,metric,channel);
 const index=Math.min(Math.max(picked??rows.length-1,0),rows.length-1),active=rows[index];
 const max=Math.max(1,...rows.map(r=>r.value)),top=Math.max(4,Math.ceil(max/4)*4),step=584/Math.max(1,rows.length),y=(value:number)=>154-value/top*128;
 return <section className="social-daily" aria-label="Tren sosial harian"><div className="analytics-heading"><div><h3>Tren sosial harian</h3><p>Aktivitas menurut tanggal WIB</p></div><label>Platform<select aria-label="Platform tren sosial" value={channel} onChange={e=>{setChannel(e.target.value as typeof channel);pick(null);}}><option value="all">Semua</option>{socialChannels.map(p=><option key={p} value={p}>{sourceLabels[p]}</option>)}</select></label></div>
 <div className="analytics-toggle" aria-label="Metrik tren sosial">{(Object.keys(trendLabels) as SocialTrendMetric[]).map(m=><button key={m} type="button" aria-pressed={m===metric} onClick={()=>{setMetric(m);pick(null);}}>{trendLabels[m]}</button>)}</div>
 {rows.length>0&&<><div className="analytics-chart"><svg viewBox="0 0 652 186" role="img" aria-labelledby={id}><title id={id}>{trendLabels[metric]} harian, {channel==='all'?'semua platform':sourceLabels[channel]}. Gunakan pemilih hari untuk detail.</title>
 {[0,1,2,3,4].map(t=><g key={t}><line x1="44" x2="628" y1={y(top*t/4)} y2={y(top*t/4)} className="analytics-gridline"/><text x="34" y={y(top*t/4)+4} textAnchor="end">{nf.format(top*t/4)}</text></g>)}
 {rows.map((r,i)=><rect key={r.day} x={44+i*step+step*.14} y={y(r.value)} width={Math.max(1,step*.72)} height={154-y(r.value)} rx={Math.min(3,step*.18)} className={i===index?'social-trend-bar selected':'social-trend-bar'}/>)}
 <text x="44" y="178">{dateLabel(rows[0].day)}</text>{rows.length>2&&<text x="336" y="178" textAnchor="middle">{dateLabel(rows[Math.floor(rows.length/2)].day)}</text>}{rows.length>1&&<text x="628" y="178" textAnchor="end">{dateLabel(rows[rows.length-1].day)}</text>}</svg></div>
 {active&&<><label className="analytics-day-picker">Hari tren sosial<input type="range" min="0" max={Math.max(0,rows.length-1)} value={index} onChange={e=>pick(Number(e.target.value))} aria-valuetext={dateLabel(active.day,true)+': '+fmt(active.value)+' '+trendLabels[metric]}/></label><div className="analytics-day-detail" aria-live="polite"><strong>{dateLabel(active.day,true)}</strong><span>{fmt(active.value)} {trendLabels[metric]}</span></div></>}</>}
 <p className="analytics-footnote">Terbit dihitung menurut tanggal jadwal. Tampilan situs dan klik berasal dari rujukan platform, bukan views atau jangkauan native Meta.</p>
 </section>;
}
export function SocialOverviewPanel({report}:{report:SocialReport}){
 const data=report.overview;
 if(!data)return <p className="muted">Ringkasan native belum tersedia. Rincian laporan tetap dapat digunakan.</p>;
 return <div className="social-overview" aria-label="Ringkasan lintas platform"><div className="social-platform-grid">
 {socialChannels.map(channel=>{
  const d=report.delivery.find(x=>x.platform===channel),t=report.referrals.find(x=>x.platform===channel),n=data.native.find(x=>x.channel===channel),metric=(key:string)=>n?.metrics.find(x=>x.key===key),rate=d?deliveryRate(d):null,eligible=n?.eligible??0;
  return <article className="social-platform-card" key={channel} aria-label={sourceLabels[channel]+' ringkasan'}><div className="social-platform-heading"><Icon name={channel}/><h3>{sourceLabels[channel]}</h3><span>{rate===null?'—':percentage(rate)}</span></div>
  <div className="social-native-grid"><div className="social-native-metric"><span>Terbit</span><strong>{fmt(d?.published)}</strong><small>{fmt(d?.failed)} gagal · {fmt(d?.uncertain)} belum pasti</small></div><div className="social-native-metric"><span>Data native</span><strong>{fmt(n?.observed)}/{eligible}</strong><small>{fmt(n?.comparable)} sampel 24–28 jam</small></div></div>
  <div className="social-coverage" aria-label={'Cakupan native '+(n?.observed??0)+' dari '+eligible}><span style={{width:(eligible?Math.min(100,(n?.observed??0)/eligible*100):0)+'%'}}/></div>
  <div className="social-native-grid">{(channel==='threads'?['views','likes','replies','reposts','quotes','shares']:['reactions','comments']).map(key=><NativeMetricValue key={key} metric={metric(key)} label={channel==='instagram'&&key==='reactions'?'Suka':metricLabels[key]} eligible={eligible}/>)}</div>
  <div className="social-native-grid social-referral-grid"><div className="social-native-metric"><span>Tampilan situs</span><strong>{fmt(t?.views)}</strong></div><div className="social-native-metric"><span>Klik marketplace</span><strong>{fmt(t?.clicks)}</strong></div></div>
  <small className="muted">Data native terakhir: {when(n?.last_observed)}</small></article>;
 })}
 </div><div className="social-sync"><small>Meta: {syncLabels[data.sync.meta?.state??'']??'Belum tersedia'} · {when(data.sync.meta?.checked_at)}</small><small>Threads: {syncLabels[data.sync.threads?.state??'']??'Belum tersedia'} · {when(data.sync.threads?.checked_at)}</small></div>
 <p className="analytics-footnote">Jumlah native berasal dari pengukuran kumulatif terbaru untuk konten terkonfirmasi dalam periode jadwal terpilih. Cakupan setiap metrik ditampilkan terpisah; — berarti belum terukur. Umur konten berbeda, sehingga jumlah ini bukan perbandingan performa setara. Jangkauan Facebook/Instagram belum digabung karena belum terverifikasi. Klik marketplace bukan penjualan.</p>
 <DailyTrend overview={data}/>
 </div>;
}
