'use client';
import {finderSize} from '../lib/fashion-finder';
import {useState,useRef,useEffect,useMemo} from 'react';
import type {Product} from '../lib/catalog-types';
import {Photo,currency} from './product-photo';
import {productHref} from '../lib/site-paths';
import {matchesPhotoColor,recordedColorPhotoIndex,colorNames,inspectPhotoColors,type ColorFamily} from '../lib/photo-color-discovery';
import {colorMatches} from '../lib/visual-discovery';
import {readStylist} from '../lib/stylist';
const swatches: Record<ColorFamily,string> = {
 hitam:'#242625',putih:'#fffefa',abu:'#999c9d',cokelat:'#905d40',merah:'#b43e45',
 kuning:'#e9c155',hijau:'#53785a',biru:'#4675b0',ungu:'#90699f',oranye:'#db793e'
};
export default function PhotoMatchPanel({products,saved,categories}:{products:Product[];saved:string[];categories:{id:string;name:string}[]}){
 const [prefs,setPrefs]=useState(readStylist),[suggestions,setSuggestions]=useState<ColorFamily[]>([]),[chosen,setChosen]=useState<ColorFamily|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const [preview,setPreview]=useState('');
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
 const version=useRef(0),manualChoice=useRef(false),fileInput=useRef<HTMLInputElement>(null);
 useEffect(()=>()=>{version.current++;},[]);
 const reset=()=>{version.current++;manualChoice.current=false;setPreview('');setBusy(false);setChosen(null);setSuggestions([]);setNotice('');if(fileInput.current)fileInput.current.value='';};
 const inspect=async(file:File)=>{const n=++version.current;manualChoice.current=false;setPreview('');setBusy(true);setChosen(null);setSuggestions([]);setNotice('');try{const colors=await inspectPhotoColors(file);if(version.current!==n)return;setPreview(URL.createObjectURL(file));setSuggestions(colors);if(!manualChoice.current)setChosen(colors[0]??null);if(!colors.length)setNotice('Warna dominan belum terdeteksi. Pilih warna secara manual.');}catch{if(version.current===n)setNotice('Foto tidak dapat dibaca. Gunakan JPEG, PNG atau WebP maksimal 8 MB, atau pilih warna manual.');}finally{if(version.current===n)setBusy(false);}};
 const sizes=useMemo(()=>[...new Set(products.filter(p=>p.status==='active'&&(!prefs.category||p.category_id===prefs.category)).flatMap(p=>p.sizes??[]).map(finderSize).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id',{numeric:true})),[products,prefs.category]);
 const resultPanel=useRef<HTMLElement>(null);
 const results=useMemo(()=>chosen?colorMatches(products,chosen,{audience:prefs.audience,category:prefs.category,budget:prefs.budget,size:prefs.size,color:''},saved):[],[products,chosen,prefs.audience,prefs.category,prefs.budget,prefs.size,saved]);
 return <section className="photo-match-panel" aria-label="Find My Match">
 <div className="match-controls"><h3>Find My Match</h3><p>Cari produk dari warna foto atau pilih warna sendiri. Foto diproses hanya di perangkat ini.</p>
 <label className="photo-match-upload">
   {preview ? <img src={preview} alt="Pratinjau foto referensi"/> : <span aria-hidden="true">＋</span>}
   <strong>{preview?'Ganti foto':'Pilih foto referensi'}</strong>
   <small>JPG, PNG, WebP · maks. 8 MB</small>
   <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Foto referensi" onChange={e=>{const f=e.currentTarget.files?.[0];if(f)void inspect(f);}}/></label>
 {busy&&<p role="status">Membaca warna…</p>}{notice&&<p role="status">{notice}</p>}
 {suggestions.length>0 && <p>Warna dominan · {suggestions.map(key=>colorNames[key]).join(', ')}</p>}
 <h3>{suggestions.length?'Pilih warna dari foto':'Atau pilih warna'}</h3>
 <div className="match-palette" role="group" aria-label="Warna yang dicari">
   {[...suggestions,...(Object.keys(colorNames) as ColorFamily[]).filter(k=>!suggestions.includes(k))].map(key =>
     <button type="button" key={key} aria-pressed={chosen===key} onClick={()=>{manualChoice.current=true;setChosen(key);}}>
       <span aria-hidden="true" style={{backgroundColor:swatches[key]}}/>
       {colorNames[key]}
     </button>)}
 </div>
 <details><summary>Kategori, ukuran dan anggaran</summary><div className="stylist-form"><label>Segmen<select aria-label="Segmen pencocokan" value={prefs.audience} onChange={e=>setPrefs(p=>({...p,audience:e.target.value}))}><option value="">Semua</option><option value="women">Wanita</option><option value="men">Pria</option><option value="kids">Anak</option><option value="unisex">Unisex</option></select></label><label>Kategori<select aria-label="Kategori pencocokan" value={prefs.category} onChange={e=>setPrefs(p=>({...p,category:e.target.value,size:""}))}><option value="">Semua</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Ukuran<select aria-label="Ukuran pencocokan" value={prefs.size??''} onChange={e=>setPrefs(p=>({...p,size:e.target.value}))}><option value="">Semua ukuran</option>{sizes.map(size=><option key={size}>{size}</option>)}</select></label><label>Anggaran maksimal (Rp)<input aria-label="Anggaran pencocokan" inputMode="numeric" maxLength={9} value={prefs.budget} onChange={e=>setPrefs(p=>({...p,budget:e.target.value}))}/></label></div></details>{prefs.size&&<button type="button" className="chip" onClick={()=>setPrefs(p=>({...p,size:''}))}>Ukuran {prefs.size} ×</button>}
 {chosen&&results.length>0&&<button type="button" className="chip match-skip" onClick={()=>{resultPanel.current?.focus({preventScroll:true});resultPanel.current?.scrollIntoView({block:'start'});}}>Lihat {results.length} hasil ↓</button>}
 {(chosen||preview||busy||notice)&&<button type="button" className="text-link" onClick={reset}>Hapus referensi</button>}
 </div>{chosen&&<section ref={resultPanel} tabIndex={-1} className="match-results" aria-label="Hasil pencocokan warna"><h3>Pilihan warna {colorNames[chosen]}</h3><p>Cocok berdasarkan warna varian. Foto varian ditampilkan jika label foto cocok secara eksplisit; foto lainnya dapat berbeda warna.</p>{results.length?<ul className="stylist-results">{results.map(p=><li key={p.id}><a href={productHref(p.slug)} aria-label={'Lihat foto '+p.name}><Photo p={p} index={recordedColorPhotoIndex(p.colors,p.product_images,chosen)??0} small/></a><div><a href={productHref(p.slug)}>{p.name}</a><strong>{currency(p.price)}</strong><small>{'Varian · '+p.colors.filter(c=>matchesPhotoColor([c],chosen)).join(', ')}</small></div></li>)}</ul>:<p>Belum ada produk sesuai warna dan filter ini.</p>}</section>}
 </section>;
}
