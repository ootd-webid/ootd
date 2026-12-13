'use client';
import {useEffect,useState,useRef} from 'react';
import type {Look,Product} from '../lib/catalog-types';
import {lookProducts} from '../lib/catalog-integrity';
import {productHref} from '../lib/site-paths';
import {Photo,currency} from './product-photo';
import {addCollection,collectionEvent,readCollections,saveCollections,toggleCollectionProduct} from '../lib/personal-collections';
import {validSlug} from '../lib/seo-content';
import {audienceLabels} from '../supabase/functions/ootd-caption/audience';
import {inspectPhotoColors,matchesPhotoColor,colorNames,type ColorFamily} from '../lib/photo-color-discovery';
import {emptyFinder,findFashion,parseFinderBudget,paletteLabels,matchesPalette,type FashionPalette,type FinderPreferences} from '../lib/fashion-finder';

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

export function FashionFinder({products,categories}:{products:Product[];categories:{id:string;name:string}[]}){
 const [prefs,setPrefs]=useState(emptyFinder),[limit,setLimit]=useState(12);
 const [photoColors,setPhotoColors]=useState<ColorFamily[]>([]),[photoColor,setPhotoColor]=useState<ColorFamily|''>(''),[photoStatus,setPhotoStatus]=useState('');
 const photoRequest=useRef(0);
 useEffect(()=>()=>{photoRequest.current++;},[]);
 function clearPhoto(){photoRequest.current++;setPhotoColors([]);setPhotoColor('');setPhotoStatus('');}
 async function readPhoto(file:File){clearPhoto();const request=photoRequest.current;setPhotoStatus('Memeriksa warna foto…');try{const colors=await inspectPhotoColors(file);if(request!==photoRequest.current)return;setPhotoColors(colors);setPhotoStatus(colors.length?'Pilih perkiraan warna yang ingin dicari.':'Warna belum dapat ditentukan. Coba foto lain.');}catch{if(request===photoRequest.current)setPhotoStatus('Foto tidak dapat dibaca. Gunakan JPG, PNG atau WebP maksimal 8 MB.');}}
 const patch=(value:Partial<FinderPreferences>)=>{setPrefs(p=>({...p,...value}));setLimit(12);};
 const available=products.filter(p=>p.status==='active');
 const colors=[...new Set(available.flatMap(p=>p.colors??[]).map(c=>c.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id')).slice(0,100);
 const results=findFashion(products,prefs).filter(p=>!photoColor||matchesPhotoColor(p.colors??[],photoColor));
 const palettes=(Object.keys(paletteLabels) as FashionPalette[]).filter(key=>available.some(p=>matchesPalette(p,key)));
 return <div className="fashion-finder">
  {palettes.length>0&&<div className="catalog-quick"><strong>Koleksi warna</strong><div className="chips" role="group" aria-label="Koleksi warna">{palettes.map(key=><button key={key} className="chip" type="button" aria-pressed={prefs.palette===key} onClick={()=>{setPhotoColor('');patch({palette:prefs.palette===key?'':key,color:''});}}>{paletteLabels[key]}</button>)}</div><small>Dikelompokkan berdasarkan warna yang tercatat di katalog.</small></div>}
  <details className="photo-discovery"><summary>Cari warna dari foto</summary><p><small>Foto diproses di perangkat ini, tidak diunggah. Perkiraan warna bagian tengah foto dapat dipengaruhi latar dan pencahayaan; bukan pencocokan model pakaian.</small></p><label className="photo-discovery-input">Pilih foto<input aria-label="Foto referensi warna" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void readPhoto(file);}}/></label>{photoStatus&&<p role="status">{photoStatus}</p>}{photoColors.length>0&&<div className="chips" role="group" aria-label="Perkiraan warna foto">{photoColors.map(color=><button type="button" className="chip" key={color} aria-pressed={photoColor===color} onClick={()=>{patch({color:'',palette:''});setPhotoColor(photoColor===color?'':color);}}>{colorNames[color]}</button>)}</div>}{(photoStatus||photoColors.length>0)&&<button type="button" className="text-link" onClick={clearPhoto}>Hapus referensi</button>}</details>
  <div className="finder-controls">
   <label>Gaya<select value={prefs.audience} onChange={e=>patch({audience:e.target.value})}><option value="">Semua</option>{Object.entries(audienceLabels).filter(([key])=>key!=='unknown'&&available.some(p=>p.audience===key)).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <label>Kategori<select value={prefs.category} onChange={e=>patch({category:e.target.value})}><option value="">Semua</option>{categories.filter(c=>available.some(p=>p.category_id===c.id)).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label>Anggaran maksimal (Rp)<input type="text" inputMode="numeric" maxLength={9} placeholder="Contoh: 150000" value={prefs.budget} onChange={e=>patch({budget:e.target.value})}/></label>
   <label>Warna<select value={prefs.color} onChange={e=>{setPhotoColor('');patch({color:e.target.value,palette:''});}}><option value="">Semua</option>{colors.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
  </div>
  <div className="collection-summary"><p role="status">{parseFinderBudget(prefs.budget)===undefined?'Masukkan anggaran dalam angka.':results.length+' produk cocok'}</p><button className="text-link" type="button" onClick={()=>{setPrefs(emptyFinder);setLimit(12);clearPhoto();}}>Reset</button></div>
  <div className="discovery-look-grid">{results.slice(0,limit).map(p=><a className="discovery-look-card finder-product" key={p.id} href={productHref(p.slug)}><Photo p={p} small/><strong>{p.name}</strong><small>{currency(p.price)}</small></a>)}</div>
  {results.length>limit&&<button className="btn alt" type="button" onClick={()=>setLimit(v=>v+12)}>Lihat lainnya</button>}
  <small>Harga mengikuti data etalase dan dapat berubah di marketplace.</small>
 </div>;
}
