import {requireAdmin} from '../../../lib/admin-auth';
import {OutfitEditor} from './editor';
import Link from 'next/link';
import {notFound} from 'next/navigation';
export default async function Page({searchParams}:{searchParams:Promise<{edit?:string;hasil?:string}>}){
  const {sb}=await requireAdmin();const {edit,hasil}=await searchParams;
  const [looks,products]=await Promise.all([sb.from('outfit_sets').select('id,slug,title,description,status,cover_url,outfit_set_items(product_id,position,hotspot_x,hotspot_y)').order('position'),sb.from('products').select('id,name,product_images(id)').is('deleted_at',null).order('name')]);
  if(looks.error||products.error)throw Error('Set gagal dimuat.');const set=looks.data.find(s=>s.id===edit);if(edit&&edit!=='baru'&&!set)notFound();
  return <><h1>{edit?(set?'Ubah outfit set':'Tambah outfit set'):'Outfit set'}</h1>{edit?<><Link className="back" href="/admin/outfit-set">← Daftar set</Link><OutfitEditor set={set} products={products.data}/></>:<><Link className="btn" href="?edit=baru">Tambah outfit set</Link>{hasil&&<p role="status">Set disimpan.</p>}{looks.data.length?looks.data.map(s=><p key={s.id}><Link className="text-link" href={'?edit='+s.id}>{s.title}</Link> · {s.outfit_set_items.length} produk</p>):<p>Belum ada set. Buat yang pertama.</p>}</>}</>;
}
