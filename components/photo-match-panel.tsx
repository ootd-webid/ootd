'use client';
import {useState,useRef,useEffect} from 'react';
import type {Product} from '../lib/catalog-types';
import {Photo,currency} from './product-photo';
import {productHref} from '../lib/site-paths';
import {colorNames,inspectPhotoColors,type ColorFamily} from '../lib/photo-color-discovery';
import {colorMatches} from '../lib/visual-discovery';
import {readStylist} from '../lib/stylist';
export default function PhotoMatchPanel({products,saved,categories}:{products:Product[];saved:string[];categories:{id:string;name:string}[]}){
 const [prefs,setPrefs]=useState(readStylist),[suggestions,setSuggestions]=useState<ColorFamily[]>([]),[chosen,setChosen]=useState<ColorFamily|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const version=useRef(0),fileInput=useRef<HTMLInputElement>(null);
 useEffect(()=>()=>{version.current++;},[]);
 const reset=()=>{version.current++;setBusy(false);setChosen(null);setSuggestions([]);setNotice('');if(fileInput.current)fileInput.current.value='';};
 const inspect=async(file:File)=>{const n=++version.current;setBusy(true);setChosen(null);setSuggestions([]);setNotice('');try{const colors=await inspectPhotoColors(file);if(version.current!==n)return;setSuggestions(colors);if(!colors.length)setNotice('Warna dominan belum terdeteksi. Pilih warna secara manual.');}catch{if(version.current===n)setNotice('Foto tidak dapat dibaca. Gunakan JPEG, PNG atau WebP maksimal 8 MB, atau pilih warna manual.');}finally{if(version.current===n)setBusy(false);}};
 const results=chosen?colorMatches(products,chosen,{audience:prefs.audience,category:prefs.category,budget:prefs.budget,color:''},saved):[];
 return <section className="photo-match-panel" aria-label="Find My Match">
 <h3>Find My Match</h3><p>Pilih foto sebagai referensi warna. Foto diproses di perangkat ini, tidak diunggah atau disimpan. Warna, cahaya dan latar dapat memengaruhi hasil.</p>
 <label className="photo-match-upload">Foto referensi<input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Foto referensi" onChange={e=>{const f=e.currentTarget.files?.[0];if(f)void inspect(f);}}/></label>
 {busy&&<p role="status">Membaca warna…</p>}{notice&&<p role="status">{notice}</p>}
 {suggestions.length>0&&<div><h3>Konfirmasi warna</h3><div className="chips">{suggestions.map(c=><button key={c} className="chip" type="button" aria-pressed={chosen===c} onClick={()=>setChosen(c)}>{colorNames[c]}</button>)}</div></div>}
 <label>Warna yang dicari<select aria-label="Warna yang dicari" value={chosen??''} onChange={e=>setChosen((e.target.value||null) as ColorFamily|null)}><option value="">Pilih warna</option>{Object.entries(colorNames).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 <div className="stylist-form"><label>Segmen<select aria-label="Segmen pencocokan" value={prefs.audience} onChange={e=>setPrefs(p=>({...p,audience:e.target.value}))}><option value="">Semua</option><option value="women">Wanita</option><option value="men">Pria</option><option value="kids">Anak</option><option value="unisex">Unisex</option></select></label><label>Kategori<select aria-label="Kategori pencocokan" value={prefs.category} onChange={e=>setPrefs(p=>({...p,category:e.target.value}))}><option value="">Semua</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Anggaran maksimal (Rp)<input aria-label="Anggaran pencocokan" inputMode="numeric" maxLength={9} value={prefs.budget} onChange={e=>setPrefs(p=>({...p,budget:e.target.value}))}/></label></div>
 <button type="button" className="text-link" onClick={reset}>Hapus referensi</button>
 {chosen&&<section aria-label="Hasil pencocokan warna"><h3>Pilihan warna {colorNames[chosen]}</h3><p>Hasil berdasarkan warna yang tercatat dalam katalog, bukan kemiripan bentuk atau motif.</p>{results.length?<ul className="stylist-results">{results.map(p=><li key={p.id}><Photo p={p} small/><div><a href={productHref(p.slug)}>{p.name}</a><strong>{currency(p.price)}</strong><small>{p.colors.join(', ')}</small></div></li>)}</ul>:<p>Belum ada produk sesuai warna dan filter ini.</p>}</section>}
 </section>;
}
