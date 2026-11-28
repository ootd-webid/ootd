import { notFound } from 'next/navigation';
import { requireAdmin } from '../../../lib/admin-auth';
import { ProductForm } from './form';
export async function Editor({ id }: { id?:string }) {
  const { sb } = await requireAdmin();
  const categories = await sb.from('categories').select('id,name').order('position').order('name');
  if (categories.error) throw new Error('Kategori gagal dimuat.');
  const product = id ? await sb.from('products').select('id,name,category_id,price,status,affiliate_url,marketplace,note,sizes,colors').eq('id',id).is('deleted_at',null).maybeSingle() : null;
  if (product?.error) throw new Error('Produk gagal dimuat.');
  if (id && !product?.data) notFound();
  return <><h1>{id ? 'Ubah produk' : 'Tambah produk'}</h1><ProductForm categories={categories.data} product={product?.data ?? undefined}/></>;
}
