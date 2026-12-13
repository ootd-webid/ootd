'use client';
import {productHref} from '../lib/site-paths';
import {useCatalogImage} from './catalog-image';
import {AffiliateLink} from './attribution';
import {currency} from './product-photo';
import {useRef,useState} from 'react';
import {lookCover,lookHotspots} from '../lib/catalog-integrity';
import type {Product,Look} from '../lib/catalog-types';

export function LookDetail({look,products}:{look:Look;products:Product[]}){
  const purchase=useRef<HTMLDialogElement>(null);const [selected,setSelected]=useState('');const path=lookCover(look,products);const {ref,src:image,fail}=useCatalogImage(path||'',true);
  const picked=products.find(p=>p.id===selected);
  const hotspots=lookHotspots(look,products);
  const available=products.filter(p=>p.status==='active');
  return <><h1>{look.title}</h1><p>{look.description}</p><div className="details-grid"><div className="look-image" ref={ref}>{image?<img src={image} alt={look.title} fetchPriority="high" decoding="async" onError={fail}/>:<div className="missing-photo">OOTD</div>}
  {image&&hotspots.map(({product:p,x,y})=><button type="button" className="hotspot" key={p.id} style={{left:'clamp(22px, '+x+'%, calc(100% - 22px))',top:'clamp(22px, '+y+'%, calc(100% - 22px))'}} aria-label={p.name} aria-pressed={selected===p.id} onClick={()=>setSelected(p.id)}>+</button>)}</div>
  <div>{picked&&<p role="status"><a className="text-link" href={productHref(picked.slug)}>{picked.name} · Lihat produk</a> · {currency(picked.price)}{picked.status!=='active'?' · Stok habis':''}</p>}<h2>Item dalam set</h2><p><strong>Estimasi total: {currency(available.reduce((sum,p)=>sum+p.price,0))}</strong><br/><small>Harga dapat berubah di marketplace. Hanya item aktif yang dihitung.</small></p><ul>{products.map(p=><li key={p.id}><a href={productHref(p.slug)}>{p.name} · Rp{p.price.toLocaleString('id-ID')}{p.status!=='active'?' · Stok habis':''}</a></li>)}</ul>{products.some(p=>p.status==='active')&&<button className="btn" onClick={()=>purchase.current?.showModal()}>Lihat pilihan pembelian</button>}</div></div>
  <dialog ref={purchase} aria-label="Beli item dalam set"><button className="btn alt close" onClick={()=>purchase.current?.close()}>Tutup</button><h2>Beli item dalam set</h2><p>Buka setiap item untuk melanjutkan pembelian di marketplace.</p>{products.filter(p=>p.status==='active').map(p=><p key={p.id}><AffiliateLink className="text-link" slug={p.slug}>{p.name} ↗</AffiliateLink></p>)}</dialog></>;
}
