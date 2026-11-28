import Link from 'next/link';
import { requireAdmin } from '../../../lib/admin-auth';
import { ProductList } from './list';
import {adminProductFilters,PRODUCT_PAGE_SIZE} from '../../../lib/admin-ui';
type Filters = { hasil?:string; q?:string; kategori?:string; status?:string; urut?:string; halaman?:string };
export default async function Products({ searchParams }: { searchParams:Promise<Filters> }) {
  const { sb } = await requireAdmin();
  const filters = adminProductFilters(await searchParams);
  const trash = filters.status === 'sampah';
  const page = Number(filters.halaman);
  let query = sb.from('products').select('id,name,price,status,marketplace,price_checked_at,category_id,clicks(count),product_images(url,position)',{count:'exact'});
  query = trash ? query.gte('deleted_at',new Date(Date.now()-30*86400000).toISOString()) : query.is('deleted_at',null);
  if (!trash && filters.status) query = query.eq('status',filters.status);
  if (filters.kategori) query = query.eq('category_id',filters.kategori);
  if (filters.q) query = query.ilike('name','%'+filters.q.slice(0,200).replace(/[\\%_]/g,'\\$&')+'%');
  const [products,categories] = await Promise.all([query.order(filters.urut==='baru'?'created_at':filters.urut.startsWith('harga')?'price':'name',{ascending:!['baru','harga-tinggi'].includes(filters.urut)}).order('id').range((page-1)*PRODUCT_PAGE_SIZE,page*PRODUCT_PAGE_SIZE-1),sb.from('categories').select('id,name').order('position').order('name')]);
  const rows=await Promise.all((products.data??[]).map(async product=>{
    const cover=product.product_images.sort((a,b)=>a.position-b.position)[0];
    const thumbnail=cover ? await sb.storage.from('fashion-images').createSignedUrl(cover.url.replace(/-1080\.webp$/,'-360.webp'),900) : null;
    return {...product,thumbnail:thumbnail?.data?.signedUrl,clickCount:product.clicks[0]?.count??0};
  }));
  const pageLink = (n:number) => '?' + new URLSearchParams({...filters,hasil:'',halaman:String(n)});
  return <><div className="section-head"><h1>Produk</h1><Link className="btn" href="/admin/produk/baru">Tambah produk</Link></div>
    {filters.hasil==='tersimpan' && <p role="status">Produk disimpan.</p>}
    <form className="category-form panel admin-filters"><label>Cari produk<input name="q" defaultValue={filters.q}/></label>
      <label>Kategori<select name="kategori" defaultValue={filters.kategori}><option value="">Semua kategori</option>{categories.data?.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
      <label>Status<select name="status" defaultValue={filters.status}><option value="">Semua status</option><option value="draft">Draf</option><option value="active">Tayang</option><option value="hidden">Tersembunyi</option><option value="soldout">Habis</option><option value="sampah">Dihapus (30 hari)</option></select></label>
      <label>Urutan<select name="urut" defaultValue={filters.urut}><option value="nama">Nama</option><option value="harga">Harga terendah</option><option value="harga-tinggi">Harga tertinggi</option><option value="baru">Terbaru</option></select></label><button className="btn">Tampilkan</button><Link className="btn alt" href="/admin/produk">Hapus filter</Link></form>
    {products.error||categories.error?<p role="alert">Daftar produk gagal dimuat.</p>:products.data.length?<ProductList key={JSON.stringify(filters)} rows={rows} categories={categories.data} trash={trash}/>:<section className="empty"><h2>Belum ada produk yang sesuai</h2><Link className="btn alt" href="/admin/produk">Lihat semua produk</Link></section>}
    {!products.error&&<nav className="admin-pagination" aria-label="Halaman produk"><span>{products.count??0} produk · Halaman {page}</span>{page>1&&<Link className="btn alt" href={pageLink(page-1)}>Sebelumnya</Link>}{(products.count??0)>page*PRODUCT_PAGE_SIZE&&<Link className="btn alt" href={pageLink(page+1)}>Berikutnya</Link>}</nav>}
  </>;
}
