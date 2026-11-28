'use client';
import { useActionState, useState, useTransition } from 'react';
import { saveProduct } from './actions';
import { previewLink } from './preview-action';
export type Product = { id: string; name: string; category_id: string; price: number; status: string; affiliate_url: string; marketplace: string; note: string; sizes: string[]; colors: string[] };
export function ProductForm({ product:p, categories }: { product?: Product; categories: {id:string;name:string}[] }) {
  const [error, action, pending] = useActionState(saveProduct,'');
  const [link,setLink]=useState(p?.affiliate_url??'');
  const [name,setName]=useState(p?.name??'');
  const [market,setMarket]=useState(p?.marketplace??'shopee');
  const [notice,setNotice]=useState('');
  const [image,setImage]=useState('');
  const [reading,startReading]=useTransition();
  return <form action={action} className="product-form">
    <input type="hidden" name="id" value={p?.id ?? ''}/>
    <label>Tautan afiliasi<input type="url" name="affiliate_url" required value={link} disabled={reading} onChange={e=>{setLink(e.target.value);setImage('');setNotice('');}}/></label>
    <button type="button" disabled={!link||reading} onClick={()=>startReading(async()=>{
      const result=await previewLink(link);
      if(!result) {setNotice('Tidak bisa mengisi otomatis, isi manual ya.');return;}
      setName(current=>current||result.title);setMarket(result.marketplace);setImage(result.image);
      setNotice('Tautan diperiksa. Periksa kembali data produk.');
    })}>{reading?'Memeriksa…':'Isi dari tautan'}</button>
    {notice && <p role="status">{notice}</p>}
    {image && <a href={image} target="_blank" rel="noopener noreferrer">Lihat foto dari marketplace</a>}
    <label>Nama produk<input name="name" required maxLength={200} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>Kategori<select name="category_id" required defaultValue={p?.category_id ?? ''}><option value="">Pilih kategori</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Harga (Rp)<input type="number" min={1} max={2147483647} name="price" required defaultValue={p?.price}/></label>
    <label>Marketplace<select name="marketplace" value={market} onChange={e=>setMarket(e.target.value)}><option value="shopee">Shopee</option><option value="tokopedia">Tokopedia</option><option value="tiktok_shop">TikTok Shop</option></select></label>
    <label>Alasan kurator<textarea name="note" defaultValue={p?.note}/></label>
    <label>Ukuran (pisahkan dengan koma)<input name="sizes" defaultValue={p?.sizes.join(', ')}/></label>
    <label>Warna (pisahkan dengan koma)<input name="colors" defaultValue={p?.colors.join(', ')}/></label>
    <label>Status<select name="status" defaultValue={p?.status}><option value="draft">Draf</option><option value="active">Tayang</option><option value="hidden">Tersembunyi</option><option value="soldout">Habis</option></select></label>
    {error && <p role="alert">{error}</p>}<button className="btn" disabled={pending||reading}>Simpan produk</button>
  </form>;
}
