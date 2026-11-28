'use client';
import { useActionState } from 'react';
import { saveProduct } from './actions';
export type Product = { id: string; name: string; category_id: string; price: number; status: string; affiliate_url: string; marketplace: string; note: string; sizes: string[]; colors: string[] };
export function ProductForm({ product:p, categories }: { product?: Product; categories: {id:string;name:string}[] }) {
  const [error, action, pending] = useActionState(saveProduct,'');
  return <form action={action} className="product-form">
    <input type="hidden" name="id" value={p?.id ?? ''}/>
    <label>Tautan afiliasi<input type="url" name="affiliate_url" required defaultValue={p?.affiliate_url}/></label>
    <label>Nama produk<input name="name" required maxLength={200} defaultValue={p?.name}/></label>
    <label>Kategori<select name="category_id" required defaultValue={p?.category_id ?? ''}><option value="">Pilih kategori</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Harga (Rp)<input type="number" min={1} max={2147483647} name="price" required defaultValue={p?.price}/></label>
    <label>Marketplace<select name="marketplace" defaultValue={p?.marketplace}><option value="shopee">Shopee</option><option value="tokopedia">Tokopedia</option><option value="tiktok_shop">TikTok Shop</option></select></label>
    <label>Alasan kurator<textarea name="note" defaultValue={p?.note}/></label>
    <label>Ukuran (pisahkan dengan koma)<input name="sizes" defaultValue={p?.sizes.join(', ')}/></label>
    <label>Warna (pisahkan dengan koma)<input name="colors" defaultValue={p?.colors.join(', ')}/></label>
    <label>Status<select name="status" defaultValue={p?.status}><option value="draft">Draf</option><option value="active">Tayang</option><option value="hidden">Tersembunyi</option><option value="soldout">Habis</option></select></label>
    {error && <p role="alert">{error}</p>}<button className="btn" disabled={pending}>Simpan produk</button>
  </form>;
}
