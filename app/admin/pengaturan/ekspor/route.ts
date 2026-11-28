import {requireAdmin} from '../../../../lib/admin-auth';
export async function GET(){const {sb}=await requireAdmin();
 const metrics=await sb.rpc('ootd_admin_metrics',{days:90});if(metrics.error)return new Response('Ekspor gagal.',{status:503});
 const rows=(metrics.data.daily as {event_date:string;total:number}[]).map(d=>d.event_date+','+Number(d.total));
 return new Response('\uFEFF'+['Tanggal,Klik',...rows].join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="klik-ootd-90-hari.csv"','Cache-Control':'private, no-store'}});
}
