'use client';
import {useEffect,useRef,useState} from 'react';

const project=process.env.NEXT_PUBLIC_SUPABASE_URL||'';
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'';
const photoBusy='Pencarian foto sedang ramai digunakan. Silakan ketik atau deskripsikan produk yang Anda cari.';
const clearResults=()=>window.dispatchEvent(new CustomEvent('ootd-ranked-search',{detail:null}));

async function request(path:string,signal:AbortSignal,body?:object){
 return fetch(project+'/functions/v1/ootd-search/'+path,{
  method:body?'POST':'GET',headers:{apikey:key,...(body?{'Content-Type':'application/json'}:{})},
  body:body?JSON.stringify(body):undefined,signal,credentials:'omit',cache:'no-store',redirect:'error',
 });
}

async function resize(file:File){
 if(!file.type.startsWith('image/')||file.size>16*1024*1024)throw Error('Invalid image');
 const bitmap=await createImageBitmap(file);
 try{
  const limit=Math.min(1,960/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*limit));
  canvas.height=Math.max(1,Math.round(bitmap.height*limit));
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Photo unavailable');
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',.82).split(',')[1];
 }finally{bitmap.close();}
}

export function CatalogSearch({query,change}:{query:string;change(value:string):void}){
 const [features,setFeatures]=useState({text:false,photo:false});
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [hasResults,setHasResults]=useState(false);
 const current=useRef<AbortController|null>(null);
 const input=useRef<HTMLInputElement>(null);
 const camera=useRef<HTMLInputElement>(null);
 const gallery=useRef<HTMLInputElement>(null);

 useEffect(()=>{
  if(!project||!key||location.hostname!=='ootd.web.id')return;
  const controller=new AbortController();
  void request('status',AbortSignal.any([controller.signal,AbortSignal.timeout(5000)]))
   .then(r=>r.ok?r.json():null).then(v=>{
    if(!controller.signal.aborted&&v)setFeatures({text:v.text===true,photo:v.photo===true});
   }).catch(()=>{});
  return()=>{controller.abort();current.current?.abort();};
 },[]);
 useEffect(()=>{
  function reset(){current.current?.abort();current.current=null;setBusy(false);setHasResults(false);setMessage('');}
  window.addEventListener('popstate',reset);
  window.addEventListener('ootd-search-dismiss',reset);
  return()=>{window.removeEventListener('popstate',reset);window.removeEventListener('ootd-search-dismiss',reset);};
 },[]);

 function pickPhoto(input:HTMLInputElement){
  const file=input.files?.[0];
  input.value='';
  if(file)void run(file);
 }

 function reset(){
  current.current?.abort();
  current.current=null;
  setBusy(false);
  setMessage('');
  setHasResults(false);
  clearResults();
 }

 async function run(photo?:File){
  if(!photo&&(!features.text||query.trim().length<2))return;
  reset();
  const controller=new AbortController();
  current.current=controller;
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(18000)]);
  setBusy(true);
  try{
   let image:string|undefined;
   if(photo){
    try{image=await resize(photo);}catch{
     if(!controller.signal.aborted)setMessage('Foto belum bisa dibuka. Coba pilih foto JPG, PNG, atau WebP lain.');
     return;
    }
   }
   const response=await request('search',signal,{query:query.trim(),...(image?{image}:{})});
   if(controller.signal.aborted)return;
   if(!response.ok){
    if(photo){setMessage(photoBusy);input.current?.focus();}
    else setMessage('Pencarian berdasarkan deskripsi belum tersedia. Hasil pencarian biasa tetap ditampilkan.');
    return;
   }
   const data=await response.json();
   if(controller.signal.aborted)return;
   if(!Array.isArray(data.ids))throw Error('Search response invalid');
   const ids=data.ids.filter((id:unknown):id is string=>typeof id==='string').slice(0,48);
   window.dispatchEvent(new CustomEvent('ootd-ranked-search',{detail:{ids,photo:Boolean(photo)}}));
   setHasResults(true);
   if(photo)setMessage(ids.length?'Produk mirip dari foto Anda.':'Belum ada produk yang cukup mirip. Coba foto lain atau deskripsikan produk yang Anda cari.');
   else if(!ids.length)setMessage('Belum ada produk yang cocok dengan deskripsi tersebut.');
  }catch{
   if(!controller.signal.aborted){
    setMessage(photo?photoBusy:'Pencarian berdasarkan deskripsi belum tersedia. Hasil pencarian biasa tetap ditampilkan.');
    if(photo)input.current?.focus();
   }
  }finally{
   if(current.current===controller){current.current=null;setBusy(false);}
  }
 }

 return <><form className="header-search" data-enhanced={features.text||features.photo} onSubmit={e=>{e.preventDefault();void run();}}>
  <button className="catalog-search-action" type="submit" aria-label="Cari" title="Cari">
   <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg>
  </button>
  <input ref={input} type="search" aria-label="Cari produk" placeholder={features.text?'Cari nama atau deskripsikan produk…':'Cari produk…'} value={query} onChange={e=>{reset();change(e.target.value);}}/>
  {features.photo&&<button type="button" className="catalog-search-action" aria-label="Cari lewat kamera" title="Cari lewat kamera" onClick={()=>camera.current?.click()}>
   <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M8 6l2-3h4l2 3h4a2 2 0 012 2v11a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2z"/><circle cx="12" cy="13" r="4"/></svg>
  </button>}
  {features.photo&&<>
   <button type="button" className="catalog-search-action" aria-label="Pilih foto dari galeri" title="Galeri" onClick={()=>gallery.current?.click()}>
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 17 5-4 3 3 4-5 5 5"/></svg>
   </button>
   <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={e=>pickPhoto(e.currentTarget)}/>
   <input ref={gallery} type="file" accept="image/*" hidden onChange={e=>pickPhoto(e.currentTarget)}/>
  </>}
  {(busy||message||hasResults)&&<div className="catalog-search-notice">
   <span role="status">{busy?'Mencari produk…':message||'Hasil pencarian berdasarkan deskripsi.'}</span>
   {(hasResults||busy)&&<button type="button" className="text-link" onClick={()=>{reset();change('');}}>Kembali ke etalase</button>}
   {!hasResults&&!busy&&message&&<button type="button" aria-label="Tutup pemberitahuan" onClick={()=>setMessage('')}>×</button>}
  </div>}
 </form></>;
}
