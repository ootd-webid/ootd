'use client';
import {productHref,outfitHref} from '../lib/site-paths';
import {CatalogImage,useCatalogImage} from './catalog-image';
import {AffiliateLink} from './attribution';
import {useRef,useState} from 'react';
import {lookCover,coverMatches} from '../lib/catalog-integrity';
import type {Product,Look} from '../lib/catalog-types';

export function LookCards({looks,products,failed}:{looks:Look[];products:Product[];failed:boolean}){
  if(!looks.length)return <p>{failed?'Koleksi belum dapat dimuat.':'Belum ada outfit set.'}</p>;
  return <div className="look-grid">{looks.map(l=>{const path=lookCover(l,products);return <a key={l.id} href={outfitHref(l.slug)}><CatalogImage path={path||''} alt=""/><h3>{l.title}</h3>{l.description&&<p>{l.description}</p>}<p>{l.outfit_set_items.length} produk</p></a>;})}</div>;
}
export function LookDetail({look,products}:{look:Look;products:Product[]}){
  const purchase=useRef<HTMLDialogElement>(null);const [selected,setSelected]=useState('');const path=lookCover(look,products);const {ref,src:image,fail}=useCatalogImage(path||'',true);
  const picked=products.find(p=>p.id===selected);
  return <><h1>{look.title}</h1><p>{look.description}</p><div className="details-grid"><div className="look-image" ref={ref}>{image?<img src={image} alt={look.title} fetchPriority="high" decoding="async" onError={fail}/>:<div className="missing-photo">OOTD</div>}
  {image&&coverMatches(look,products)&&look.outfit_set_items.map(item=>{const p=products.find(p=>p.id===item.product_id);return p&&item.hotspot_x!==null&&item.hotspot_y!==null?<button className="hotspot" key={item.product_id} style={{left:item.hotspot_x+'%',top:item.hotspot_y+'%'}} aria-label={p.name} aria-pressed={selected===p.id} onClick={()=>setSelected(p.id)}>+</button>:null;})}</div>
  <div>{picked&&<p role="status"><a className="text-link" href={productHref(picked.slug)}>{picked.name} · Lihat produk</a></p>}<h2>Item dalam set</h2><ul>{products.map(p=><li key={p.id}><a href={productHref(p.slug)}>{p.name} · Rp{p.price.toLocaleString('id-ID')}</a></li>)}</ul>{products.some(p=>p.status==='active')&&<button className="btn" onClick={()=>purchase.current?.showModal()}>Beli semua item</button>}</div></div>
  <dialog ref={purchase} aria-label="Beli item dalam set"><button className="btn alt close" onClick={()=>purchase.current?.close()}>Tutup</button><h2>Beli item dalam set</h2><p>Buka setiap item untuk melanjutkan pembelian di marketplace.</p>{products.filter(p=>p.status==='active').map(p=><p key={p.id}><AffiliateLink className="text-link" slug={p.slug}>{p.name} ↗</AffiliateLink></p>)}</dialog></>;
}
