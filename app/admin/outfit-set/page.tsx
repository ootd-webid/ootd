import {requireAdmin} from '../../../lib/admin-auth';
import {OutfitEditor} from './editor';
import {customCoverId} from '../../../lib/outfit-cover';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {z} from 'zod';
export default async function Page({searchParams}:{searchParams:Promise<{edit?:string;hasil?:string}>}){
  const {sb}=await requireAdmin();const {edit,hasil}=await searchParams;
  const [looks,products]=await Promise.all([sb.from('outfit_sets').select('id,slug,title,description,status,cover_url,outfit_set_items(product_id,position,hotspot_x,hotspot_y)').order('position').order('id'),sb.from('products').select('id,name,product_images(id,position)').is('deleted_at',null).order('name')]);
  if(looks.error||products.error)throw Error('Set gagal dimuat.');
  const set=looks.data.find(s=>s.id===edit);if(edit&&edit!=='baru'&&!set)notFound();
  const labels:Record<string,string>={draft:'Draf',active:'Tayang',hidden:'Tersembunyi'};
  return <><div className="section-head"><h1>{edit?(set?'Ubah outfit set':'Tambah outfit set'):'Outfit set'}</h1>{!edit&&<Link className="btn" href="?edit=baru">Tambah outfit set</Link>}</div>
  {edit?<><Link className="back" href="/admin/outfit-set">← Daftar set</Link><OutfitEditor key={edit} set={set} products={products.data.map(p=>({...p,product_images:p.product_images.slice().sort((a,b)=>a.position-b.position)}))}/></>:<>
    {hasil==='tersimpan'&&<p role="status">Set disimpan.</p>}
    {looks.data.length?<div className="outfit-admin-list">{looks.data.map(s=>{
      const custom=customCoverId(s.cover_url),product=s.cover_url?.startsWith('/foto/')?s.cover_url.slice(6):'';
      const src=custom?'/admin/outfit-set/foto/'+custom+'?custom=1':z.uuid().safeParse(product).success?'/admin/outfit-set/foto/'+product:'';
      return <article className="outfit-admin-card" key={s.id}>{src?<img src={src} alt=""/>:<span className="missing-photo" aria-hidden="true">—</span>}<div><h2>{s.title}</h2><p>{labels[s.status]??s.status} · {s.outfit_set_items.length} produk</p></div><Link className="btn alt" href={'?edit='+s.id}>Ubah<span className="sr-only"> {s.title}</span></Link></article>;
    })}</div>:<section className="empty"><h2>Belum ada outfit set</h2><p>Gabungkan produk menjadi satu inspirasi gaya.</p><Link className="btn" href="?edit=baru">Buat outfit pertama</Link></section>}
  </>}</>;
}
