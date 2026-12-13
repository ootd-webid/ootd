'use client';
import {useEffect,useState} from 'react';
import type {Look,Product} from '../lib/catalog-types';
import {lookProducts} from '../lib/catalog-integrity';
import {productHref} from '../lib/site-paths';
import {Photo,currency} from './product-photo';
import {addCollection,collectionEvent,readCollections,saveCollections,toggleCollectionProduct} from '../lib/personal-collections';
import {validSlug} from '../lib/seo-content';

export function CuratedLooks({products,load}:{products:Product[];load:(products:Product[])=>Promise<Look[]>}){
 const [rows,setRows]=useState<Look[]|null>(null),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setFailed(false);setRows(null);void load(products).then(items=>{if(active)setRows(items);}).catch(()=>{if(active)setFailed(true);});return()=>{active=false;};},[load,products,retry]);
 const looks=(rows??[]).filter(l=>validSlug(l.slug)).map(look=>({look,items:lookProducts(look,products)})).filter(({items})=>items.length>=2&&items.every(p=>p.status==='active'));
 if(failed)return <p role="alert">Inspirasi belum dapat dimuat. <button type="button" className="text-link" onClick={()=>setRetry(v=>v+1)}>Coba lagi</button></p>;
 if(rows===null)return <p role="status">Memuat inspirasi…</p>;
 if(!looks.length)return <p>Belum ada inspirasi outfit yang tersedia.</p>;
 return <div className="discovery-look-grid">{looks.map(({look,items})=><a className="discovery-look-card" key={look.id} href={'/?outfit='+encodeURIComponent(look.slug)}><div className="discovery-look-photos">{items.slice(0,2).map(p=><Photo key={p.id} p={p} small/>)}</div><strong>{look.title}</strong><small>{items.length} produk · Est. {currency(items.reduce((sum,p)=>sum+p.price,0))}</small></a>)}</div>;
}

export function CollectionPanel({products,saved}:{products:Product[];saved:string[]}){
 const [collections,setCollections]=useState(readCollections),[selected,setSelected]=useState(''),[name,setName]=useState(''),[error,setError]=useState('');
 useEffect(()=>{const sync=()=>setCollections(readCollections());window.addEventListener(collectionEvent,sync);window.addEventListener('storage',sync);return()=>{window.removeEventListener(collectionEvent,sync);window.removeEventListener('storage',sync);};},[]);
 const current=collections.find(c=>c.id===selected),savedSet=new Set(saved);
 const candidates=products.filter(p=>savedSet.has(p.id)||current?.productIds.includes(p.id));
 const chosen=products.filter(p=>current?.productIds.includes(p.id));
 const unavailable=(current?.productIds.length??0)-chosen.length;
 const commit=(next:ReturnType<typeof readCollections>|null)=>{if(!next){setError('Nama sudah digunakan, tidak valid, atau batas koleksi tercapai.');return false;}if(!saveCollections(next)){setError('Penyimpanan browser tidak tersedia.');return false;}setCollections(next);setError('');return true;};
 return <div className="personal-collection-panel">
  <p><small>Koleksi disimpan hanya pada perangkat ini.</small></p>
  <form className="collection-create" onSubmit={e=>{e.preventDefault();const id=crypto.randomUUID();if(commit(addCollection(readCollections(),name,id))){setSelected(id);setName('');}}}><input aria-label="Nama koleksi" placeholder="Nama koleksi" maxLength={48} required value={name} onChange={e=>setName(e.target.value)}/><button className="btn alt" type="submit">Buat</button></form>
  {collections.length>0&&<div className="chips collection-tabs" role="group" aria-label="Koleksi pribadi">{collections.map(c=><button className="chip" key={c.id} type="button" aria-pressed={selected===c.id} onClick={()=>{setSelected(c.id);setError('');}}>{c.name}</button>)}</div>}
  {current&&<><div className="collection-summary"><strong>{chosen.length} produk · Est. {currency(chosen.filter(p=>p.status==='active').reduce((sum,p)=>sum+p.price,0))}</strong><button className="text-link" type="button" onClick={()=>{if(commit(readCollections().filter(c=>c.id!==current.id)))setSelected('');}}>Hapus koleksi</button></div>
  {unavailable>0&&<p><small>{unavailable} produk tidak tersedia di katalog.</small></p>}
  {candidates.length===0?<p>Simpan produk terlebih dahulu untuk mengisi koleksi.</p>:<div className="collection-items">{candidates.map(p=><div className="collection-item" key={p.id}><label><input type="checkbox" checked={current.productIds.includes(p.id)} onChange={()=>commit(toggleCollectionProduct(readCollections(),current.id,p.id))}/><span>{p.name}{p.status!=='active'?' · Stok habis':''}</span></label>{current.productIds.includes(p.id)&&<a className="text-link" href={productHref(p.slug)}>Lihat</a>}</div>)}</div>}</>}
  {error&&<p role="alert">{error}</p>}
 </div>;
}
