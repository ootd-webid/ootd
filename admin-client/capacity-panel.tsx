import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';
import {capacitySignal} from '../lib/business-priorities';

type Capacity={
 database_bytes:number;
 cron_bytes:number;
 cron_runs:number;
 storage_bytes:number;
 buckets:{name:string;objects:number;bytes:number}[];
 dispatch:{job_name:string;checks:number;dispatched:number}[];
};

const usageUrl='https://supabase.com/dashboard/org/hcxaavykbctkvprxpxfb/usage';
const number=new Intl.NumberFormat('id-ID');
const decimal=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
const mb=(bytes:number)=>decimal.format(bytes/1_000_000)+' MB';

export function CapacityPanel(){
 const [open,setOpen]=useState(false);
 const [report,setReport]=useState<Capacity|null>(null);
 const [error,setError]=useState(false);
 const [revision,reload]=useState(0);
 useEffect(()=>{
  if(!open)return;
  let active=true;
  setError(false);
  async function load(){
   try{
    const client=await requireAdmin();
    const result=await client.rpc('ootd_studio_capacity');
    if(result.error||!result.data)throw Error('capacity_unavailable');
    if(active)setReport(result.data as Capacity);
   }catch{
    if(active)setError(true);
   }
  }
  void load();
  return()=>{active=false;};
 },[open,revision]);

 return <details className="panel analytics-daily" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>Kapasitas Supabase</summary>
  {open&&<>
   {error&&<p role="alert">Kapasitas belum bisa dimuat. <button type="button" className="btn alt" onClick={()=>reload(n=>n+1)}>Coba lagi</button></p>}
   {!error&&!report&&<p role="status">Memuat penggunaan proyek…</p>}
   {report&&!error&&<>
    <dl>
     <dt>Storage proyek</dt><dd>{mb(report.storage_bytes)} · kuota Free 1 GB per organisasi<br/><small>{capacitySignal(report.storage_bytes,650000000,750000000)?.label??'Belum dapat dinilai'} · ambang internal 650 / 750 MB; cek total organisasi sebelum menambah media.</small></dd>
     <dt>Database</dt><dd>{mb(report.database_bytes)} / 500 MB per proyek<br/><small>{capacitySignal(report.database_bytes,350000000,450000000)?.label??'Belum dapat dinilai'} · ambang internal 350 / 450 MB.</small></dd>
     <dt>Riwayat cron</dt><dd>{mb(report.cron_bytes)} · {number.format(report.cron_runs)} eksekusi OOTD dalam 24 jam</dd>
    </dl>
    {report.storage_bytes>=650000000&&<p className="muted">Prioritaskan video berukuran besar dan media sementara yang tidak lagi diperlukan. Jangan hapus media produk, arsip asli, atau media dengan status publikasi belum pasti. Sisa menuju ambang internal 750 MB: {mb(Math.max(0,750000000-report.storage_bytes))}.</p>}
    <details>
     <summary>Rincian penyimpanan</summary>
     <ul>{[...report.buckets].sort((a,b)=>b.bytes-a.bytes).map(bucket=><li key={bucket.name}>{bucket.name} · {number.format(bucket.objects)} file · {mb(bucket.bytes)}{report.storage_bytes>0?' · '+decimal.format(100*bucket.bytes/report.storage_bytes)+'%':''}</li>)}</ul>
    </details>
    {report.dispatch.length>0&&<details>
     <summary>Pekerjaan latar hari ini · WIB</summary>
     <ul>{report.dispatch.map(job=><li key={job.job_name}>
      {job.job_name==='ootd-drive-archive'?'Arsip Drive':'Sampul otomatis'} · {number.format(job.dispatched)} dikirim · {number.format(job.checks-job.dispatched)} tanpa pengiriman
     </li>)}</ul>
    </details>}
   </>}
   <p><a href={usageUrl} target="_blank" rel="noreferrer">Lihat egress, pemanggilan Edge Function, dan kuota organisasi</a></p>
  </>}
 </details>;
}
