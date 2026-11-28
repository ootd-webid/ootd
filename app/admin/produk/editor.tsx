import Link from 'next/link';
import {z} from 'zod';
import { Gallery } from './gallery';
import { notFound } from 'next/navigation';
import { requireAdmin } from '../../../lib/admin-auth';
import { ProductForm } from './form';
export async function Editor({ id }: { id?:string }) {
  const { sb } = await requireAdmin();
  if(id&&!z.uuid().safeParse(id).success)notFound();
  const categories = await sb.from('categories').select('id,name').order('position').order('name');
  if (categories.error) throw new Error('Kategori gagal dimuat.');
  const product = id ? await sb.from('products').select('id,name,category_id,price,status,affiliate_url,marketplace,note,sizes,colors').eq('id',id).is('deleted_at',null).maybeSingle() : null;
  if (product?.error) throw new Error('Produk gagal dimuat.');
  if (id && !product?.data) notFound();
  const images=id ? await sb.from('product_images').select('id,url,alt').eq('product_id',id).order('position') : null;
  if(images?.error) throw new Error('Galeri gagal dimuat.');
  const photos=await Promise.all((images?.data??[]).map(async photo=>{
    const signed=await sb.storage.from('fashion-images').createSignedUrl(photo.url,900);
    return {id:photo.id,alt:photo.alt,src:signed.data?.signedUrl??''};
  }));
  return <><Link className="back" href="/admin/produk">← Daftar produk</Link><h1>{id ? 'Ubah produk' : 'Tambah produk'}</h1>{id&&photos.length===0&&<p>Tambahkan foto produk pada bagian galeri di bawah.</p>}<ProductForm categories={categories.data} product={product?.data ?? undefined}/>{id && <Gallery id={id} photos={photos}/>}</>;
}
