'use client';
import Link from 'next/link';
import { useActionState, useState, useTransition } from 'react';
import { changeProducts } from './actions';
const states:Record<string,string> = { draft:'Draf',active:'Tayang',hidden:'Tersembunyi',soldout:'Habis' };
type Row = {id:string; name:string; status:string; price:number; marketplace:string; price_checked_at:string|null; category_id:string; thumbnail?:string; clickCount:number};
export function ProductList({ rows, categories, trash }: { rows:Row[]; categories:{id:string;name:string}[]; trash:boolean }) {
  const [message,action,pending] = useActionState(changeProducts,'');
  const [choice,setChoice] = useState(trash?'restore':'check');
  const [rowMessage,setRowMessage]=useState('');
  const [updating,startUpdate]=useTransition();
  function updateOne(id:string, action:string) {
    const data=new FormData();
    data.set('product',id); data.set('action',action);
    startUpdate(async()=>setRowMessage(await changeProducts('',data)));
  }
  return <form action={action} className="product-list">
    <div className="catalog-scroll"><table><thead><tr>{['Pilih','Produk','Kategori','Harga','Marketplace','Klik','Status','Harga dicek','Aksi'].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map(p=><tr key={p.id}><td><input type="checkbox" name="product" value={p.id} aria-label={'Pilih '+p.name}/></td>
      <td>{p.thumbnail && <img src={p.thumbnail} alt="" width={36} height={48}/>} {trash?p.name:<Link href={'/admin/produk/'+p.id}>{p.name}</Link>}</td><td>{categories.find(c=>c.id===p.category_id)?.name}</td><td>Rp{p.price.toLocaleString('id-ID')}</td><td>{{shopee:'Shopee',tiktok_shop:'TikTok Shop',tokopedia:'Tokopedia'}[p.marketplace]}</td><td>{p.clickCount}</td><td>{states[p.status]}</td><td>{p.price_checked_at?new Date(p.price_checked_at).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'}):'—'}</td><td>{!trash && <>
      <button type="button" disabled={updating||pending} onClick={()=>updateOne(p.id,p.status==='active'?'hidden':'active')}>{p.status==='active'?'Sembunyikan':'Tayangkan'}</button>
      <button type="button" disabled={updating||pending} onClick={()=>updateOne(p.id,'check')}>Tandai harga dicek</button></>}</td></tr>)}</tbody></table></div>
    <div className="category-form"><label>Tindakan<select name="action" value={choice} onChange={e=>setChoice(e.target.value)}>
      {trash?<option value="restore">Pulihkan sebagai tersembunyi</option>:<><option value="check">Tandai harga sudah dicek</option><option value="active">Tayangkan</option><option value="hidden">Sembunyikan</option><option value="category">Ganti kategori</option><option value="trash">Hapus</option></>}</select></label>
      {choice==='category' && <label>Kategori tujuan<select name="category" required>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      {choice==='trash' && <label><input type="checkbox" name="confirm" required/> Konfirmasi hapus produk terpilih</label>}
      <button className="btn" disabled={pending}>Terapkan</button></div><p role="status">{message}</p><p role="status">{rowMessage}</p>
  </form>;
}
