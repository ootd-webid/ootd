import Link from 'next/link';
import { requireAdmin } from '../../../lib/admin-auth';
import { ProductList } from './list';
type Filters = { hasil?:string; q?:string; kategori?:string; status?:string; urut?:string; halaman?:string };
export default async function Products({ searchParams }: { searchParams:Promise<Filters> }) {
  const { sb } = await requireAdmin();
  const filters = await searchParams;
  const trash = filters.status === 'sampah';
  const page = Math.max(1,Math.min(100000,Number.parseInt(filters.halaman ?? '1',10)||1));
  let query = sb.from('products').select('id,name,price,status,marketplace,price_checked_at,category_id,clicks(count),product_images(url,position)',{count:'exact'});
  query = trash ? query.gte('deleted_at',new Date(Date.now()-30*86400000).toISOString()) : query.is('deleted_at',null);
  if (!trash && filters.status) query = query.eq('status',filters.status);
  if (filters.kategori) query = query.eq('category_id',filters.kategori);
  if (filters.q) query = query.ilike('name','%'+filters.q.slice(0,200).replace(/[\\%_]/g,'\\$&')+'%');
  const [products,categories] = await Promise.all([query.order(filters.urut==='harga'?'price':'name').order('id').range((page-1)*50,page*50-1),sb.from('categories').select('id,name').order('position').order('name')]);
  const rows=await Promise.all((products.data??[]).map(async product=>{
    const cover=product.product_images.sort((a,b)=>a.position-b.position)[0];
    const thumbnail=cover ? await sb.storage.from('fashion-images').createSignedUrl(cover.url.replace(/-1080\.webp$/,'-360.webp'),900) : null;
    return {...product,thumbnail:thumbnail?.data?.signedUrl,clickCount:product.clicks[0]?.count??0};
  }));
  const pageLink = (n:number) => '?' + new URLSearchParams({...filters,halaman:String(n)});
  return <><h1>Produk</h1><Link className="btn" href="/admin/produk/baru">Tambah produk</Link>
    {filters.hasil==='tersimpan' && <p role="status">Produk disimpan.</p>}
    <form className="category-form"><label>Cari produk<input name="q" defaultValue={filters.q}/></label>
      <label>Kategori<select name="kategori" defaultValue={filters.kategori}><option value="">Semua kategori</option>{categories.data?.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
      <label>Status<select name="status" defaultValue={filters.status}><option value="">Semua status</option><option value="draft">Draf</option><option value="active">Tayang</option><option value="hidden">Tersembunyi</option><option value="soldout">Habis</option><option value="sampah">Dihapus (30 hari)</option></select></label>
      <label>Urutan<select name="urut" defaultValue={filters.urut}><option value="nama">Nama</option><option value="harga">Harga terendah</option></select></label><button className="btn">Tampilkan</button></form>
    {products.error||categories.error?<p role="alert">Daftar produk gagal dimuat.</p>:products.data.length?<ProductList key={String(trash)} rows={rows} categories={categories.data} trash={trash}/>:<p>Belum ada produk yang sesuai.</p>}
    {page>1 && <Link href={pageLink(page-1)}>Sebelumnya</Link>} {(products.count??0)>page*50 && <Link href={pageLink(page+1)}>Berikutnya</Link>}
  </>;
}
