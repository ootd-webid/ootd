import {requireAdmin} from '../../../../lib/admin-auth';
import {dailySeries,metricsPeriod} from '../../../../lib/admin-ui';
export async function GET(req:Request){
  const {sb}=await requireAdmin();
  const days=metricsPeriod(new URL(req.url).searchParams.get('hari')??'90');
  const metrics=await sb.rpc('ootd_admin_metrics',{days});
  if(metrics.error)return new Response('Ekspor gagal.',{status:503});
  const rows=dailySeries(metrics.data.daily as {event_date:string;total:number}[],days).map(d=>d.event_date+','+Number(d.total));
  return new Response('\uFEFF'+['Tanggal (UTC),Klik',...rows].join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="klik-ootd-'+days+'-hari.csv"','Cache-Control':'private, no-store'}});
}
