'use client';
import {useEffect,useState} from 'react';
import type {Product} from '../lib/catalog-types';
import {productHref} from '../lib/site-paths';
import {currency} from './product-photo';
import {addCollection,collectionEvent,readCollections,saveCollections,toggleCollectionProduct} from '../lib/personal-collections';

export function CollectionPanel({products,saved}:{products:Product[];saved:string[]}){
 const [collections,setCollections]=useState(readCollections),[selected,setSelected]=useState(''),[name,setName]=useState(''),[error,setError]=useState('');
 useEffect(()=>{const sync=()=>setCollections(readCollections());window.addEventListener(collectionEvent,sync);window.addEventListener('storage',sync);return()=>{window.removeEventListener(collectionEvent,sync);window.removeEventListener('storage',sync);};},[]);
 const current=collections.find(c=>c.id===selected),savedSet=new Set(saved);
 const candidates=products.filter(p=>savedSet.has(p.id)||current?.productIds.includes(p.id));
 const chosen=products.filter(p=>current?.productIds.includes(p.id));
 const unavailable=(current?.productIds.length??0)-chosen.length;
 const commit=(next:ReturnType<typeof readCollections>|null)=>{if(!next){setError('Nama sudah digunakan, tidak valid, atau batas koleksi tercapai.');return false;}if(!saveCollections(next)){setError('Penyimpanan browser tidak tersedia.');return false;}setCollections(next);setError('');return true;};
 return <div className="personal-collection-panel">
  <form className="collection-create" onSubmit={e=>{e.preventDefault();const id=crypto.randomUUID();if(commit(addCollection(readCollections(),name,id))){setSelected(id);setName('');}}}><input aria-label="Nama koleksi" placeholder="Nama koleksi" maxLength={48} required value={name} onChange={e=>setName(e.target.value)}/><button className="btn alt" type="submit">Buat</button></form>
  {collections.length>0&&<div className="chips collection-tabs" role="group" aria-label="Koleksi pribadi">{collections.map(c=><button className="chip" key={c.id} type="button" aria-pressed={selected===c.id} onClick={()=>{setSelected(c.id);setError('');}}>{c.name}</button>)}</div>}
  {current&&<><div className="collection-summary"><strong>{chosen.length} produk · Est. {currency(chosen.filter(p=>p.status==='active').reduce((sum,p)=>sum+p.price,0))}</strong><button className="text-link" type="button" onClick={()=>{if(commit(readCollections().filter(c=>c.id!==current.id)))setSelected('');}}>Hapus koleksi</button></div>
  {unavailable>0&&<p><small>{unavailable} produk tidak tersedia di katalog.</small></p>}
  {candidates.length===0?<p>Simpan produk terlebih dahulu untuk mengisi koleksi.</p>:<div className="collection-items">{candidates.map(p=><div className="collection-item" key={p.id}><label><input type="checkbox" checked={current.productIds.includes(p.id)} onChange={()=>commit(toggleCollectionProduct(readCollections(),current.id,p.id))}/><span>{p.name}{p.status!=='active'?' · Stok habis':''}</span></label>{current.productIds.includes(p.id)&&<a className="text-link" href={productHref(p.slug)}>Lihat</a>}</div>)}</div>}</>}
  {error&&<p role="alert">{error}</p>}
 </div>;
}

