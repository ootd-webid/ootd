'use client';
import Link from 'next/link';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { changeProducts } from './actions';
const states:Record<string,string> = { draft:'Draf',active:'Tayang',hidden:'Tersembunyi',soldout:'Habis' };
const shops:Record<string,string>={shopee:'Shopee',tiktok_shop:'TikTok Shop',tokopedia:'Tokopedia'};
type Row = {id:string; name:string; status:string; price:number; marketplace:string; price_checked_at:string|null; category_id:string; thumbnail?:string; clickCount:number};
export function ProductList({ rows, categories, trash }: { rows:Row[]; categories:{id:string;name:string}[]; trash:boolean }) {
  const [message,action,pending] = useActionState(changeProducts,'');
  const [choice,setChoice] = useState(trash?'restore':'check');
  const [selected,setSelected]=useState<string[]>([]);
  const [rowMessage,setRowMessage]=useState('');
  const [updating,startUpdate]=useTransition();
  const selectAll=useRef<HTMLInputElement>(null);
  const selectedRows=selected.filter(id=>rows.some(row=>row.id===id));
  const all=rows.length>0&&selectedRows.length===rows.length;
  useEffect(()=>{if(selectAll.current)selectAll.current.indeterminate=selectedRows.length>0&&!all;},[selectedRows.length,all]);
  function updateOne(id:string, action:string) {
    const data=new FormData();
    data.set('product',id); data.set('action',action);
    startUpdate(async()=>setRowMessage(await changeProducts('',data)));
  }
  const busy=updating||pending;
  return <form action={action} className="product-list">
    <div className="bulk-toolbar"><p aria-live="polite">{selectedRows.length} produk dipilih</p><button type="button" className="btn alt" onClick={()=>setSelected([])} disabled={!selectedRows.length||busy}>Batal pilih</button></div>
    <div className="catalog-scroll" role="region" aria-label="Daftar produk" tabIndex={0}><table><thead><tr><th scope="col"><input ref={selectAll} type="checkbox" checked={all} onChange={e=>setSelected(e.target.checked?rows.map(p=>p.id):[])} aria-label="Pilih semua produk pada halaman ini" disabled={busy}/></th>{['Produk','Kategori','Harga','Marketplace','Klik','Status','Harga dicek','Aksi'].map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map(p=><tr key={p.id}><td><input type="checkbox" name="product" value={p.id} checked={selectedRows.includes(p.id)} disabled={busy} onChange={e=>setSelected(old=>e.target.checked?[...old,p.id]:old.filter(id=>id!==p.id))} aria-label={'Pilih '+p.name}/></td>
      <td><div className="admin-product-cell">{p.thumbnail?<img src={p.thumbnail} alt="" width={36} height={48}/>:<span className="admin-thumb-placeholder" aria-hidden="true"/>}{trash?p.name:<Link className="text-link" href={'/admin/produk/'+p.id}>{p.name}</Link>}</div></td><td>{categories.find(c=>c.id===p.category_id)?.name??'—'}</td><td>Rp{p.price.toLocaleString('id-ID')}</td><td>{shops[p.marketplace]??p.marketplace}</td><td>{p.clickCount}</td><td><span className="admin-status">{states[p.status]??p.status}</span></td><td>{p.price_checked_at?new Date(p.price_checked_at).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'}):'—'}</td><td>{!trash&&<div className="admin-row-actions">
      <Link className="text-link" href={'/admin/produk/'+p.id}>Ubah</Link>
      {p.status!=='soldout'&&<button type="button" disabled={busy} onClick={()=>updateOne(p.id,p.status==='active'?'hidden':'active')}>{p.status==='active'?'Sembunyikan':'Tayangkan'}</button>}
      <button type="button" disabled={busy} onClick={()=>updateOne(p.id,'check')}>Tandai harga dicek</button></div>}</td></tr>)}</tbody></table></div>
    <div className="category-form bulk-actions"><label>Tindakan untuk produk terpilih<select name="action" value={choice} onChange={e=>setChoice(e.target.value)}>
      {trash?<option value="restore">Pulihkan sebagai tersembunyi</option>:<><option value="check">Tandai harga sudah dicek</option><option value="active">Tayangkan</option><option value="hidden">Sembunyikan</option><option value="category">Ganti kategori</option><option value="trash">Hapus</option></>}</select></label>
      {choice==='category'&&<label>Kategori tujuan<select name="category" required>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      {choice==='trash'&&<label><input type="checkbox" name="confirm" required/> Konfirmasi hapus produk terpilih</label>}
      <button className="btn" disabled={busy||!selectedRows.length}>{pending?'Menerapkan…':'Terapkan'}</button></div>{message&&<p role="status">{message}</p>}{rowMessage&&<p role="status">{rowMessage}</p>}
  </form>;
}
