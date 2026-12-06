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
 const [cameraState,setCameraState]=useState<'opening'|'ready'|'unavailable'>('opening');
 const preview=useRef<HTMLVideoElement>(null);
 const stream=useRef<MediaStream|null>(null);
 const cameraRequest=useRef(0);
 const [hasResults,setHasResults]=useState(false);
 const current=useRef<AbortController|null>(null);
 const input=useRef<HTMLInputElement>(null);
 const modal=useRef<HTMLDialogElement>(null);
 const camera=useRef<HTMLButtonElement>(null);

 useEffect(()=>{
  if(!project||!key||location.hostname!=='ootd.web.id')return;
  const controller=new AbortController();
  void request('status',AbortSignal.any([controller.signal,AbortSignal.timeout(5000)]))
   .then(r=>r.ok?r.json():null).then(v=>{
    if(!controller.signal.aborted&&v)setFeatures({text:v.text===true,photo:v.photo===true});
   }).catch(()=>{});
  return()=>{controller.abort();current.current?.abort();stopCamera();};
 },[]);
 useEffect(()=>{
  function reset(){current.current?.abort();current.current=null;setBusy(false);setHasResults(false);setMessage('');}
  window.addEventListener('popstate',reset);
  window.addEventListener('ootd-search-dismiss',reset);
  return()=>{window.removeEventListener('popstate',reset);window.removeEventListener('ootd-search-dismiss',reset);};
 },[]);

 function stopCamera(){
  cameraRequest.current++;
  stream.current?.getTracks().forEach(track=>track.stop());
  stream.current=null;
  if(preview.current)preview.current.srcObject=null;
 }

 async function openCamera(){
  stopCamera();
  setCameraState('opening');
  modal.current?.showModal();
  const version=cameraRequest.current;
  try{
   const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   if(version!==cameraRequest.current||!modal.current?.open||!preview.current){
    media.getTracks().forEach(track=>track.stop());
    return;
   }
   stream.current=media;
   preview.current.srcObject=media;
   await preview.current.play();
  }catch{
   if(version===cameraRequest.current){stopCamera();setCameraState('unavailable');}
  }
 }

 function usePhoto(file:File){
  stopCamera();
  modal.current?.close();
  void run(file);
 }

 function takePhoto(){
  const video=preview.current;
  if(!video?.videoWidth||!video.videoHeight)return;
  const scale=Math.min(1,960/Math.max(video.videoWidth,video.videoHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
  canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
  const context=canvas.getContext('2d');
  if(!context)return;
  const version=cameraRequest.current;
  context.drawImage(video,0,0,canvas.width,canvas.height);
  canvas.toBlob(blob=>{
   if(blob&&version===cameraRequest.current)usePhoto(new File([blob],'foto.jpg',{type:'image/jpeg'}));
  },'image/jpeg',.86);
 }

 function pickPhoto(input:HTMLInputElement){
  const file=input.files?.[0];
  input.value='';
  if(file)usePhoto(file);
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
  {features.photo&&<button ref={camera} type="button" className="catalog-search-action" aria-label="Cari lewat foto" title="Cari lewat foto" onClick={()=>void openCamera()}>
   <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M8 6l2-3h4l2 3h4a2 2 0 012 2v11a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2z"/><circle cx="12" cy="13" r="4"/></svg>
  </button>}
  {(busy||message||hasResults)&&<div className="catalog-search-notice">
   <span role="status">{busy?'Mencari produk…':message||'Hasil pencarian berdasarkan deskripsi.'}</span>
   {(hasResults||busy)&&<button type="button" className="text-link" onClick={()=>{reset();change('');}}>Kembali ke etalase</button>}
   {!hasResults&&!busy&&message&&<button type="button" aria-label="Tutup pemberitahuan" onClick={()=>setMessage('')}>×</button>}
  </div>}
 </form>
 <dialog ref={modal} className="catalog-photo-search" aria-labelledby="catalog-photo-title" onClose={()=>{stopCamera();camera.current?.focus();}}>
  <header className="catalog-photo-heading">
   <h2 id="catalog-photo-title">Cari lewat foto</h2>
   <button type="button" className="catalog-search-action" aria-label="Tutup kamera" onClick={()=>{stopCamera();modal.current?.close();}}>×</button>
  </header>
  <div className="catalog-camera-view" data-state={cameraState}>
   <video ref={preview} autoPlay muted playsInline aria-label="Pratinjau kamera" onLoadedData={()=>{if(stream.current)setCameraState('ready');}}/>
   {cameraState==='opening'&&<p role="status">Membuka kamera…</p>}
   {cameraState==='unavailable'&&<p role="status">Kamera tidak tersedia. Anda masih bisa memilih dari galeri.</p>}
  </div>
  <div className="catalog-photo-options">
   <label className="btn alt">Galeri<input aria-label="Pilih dari galeri" type="file" accept="image/*" onChange={e=>pickPhoto(e.currentTarget)}/></label>
   {cameraState==='unavailable'?<label className="btn">Ambil foto<input aria-label="Ambil foto lewat perangkat" type="file" accept="image/*" capture="environment" onChange={e=>pickPhoto(e.currentTarget)}/></label>:<button type="button" className="btn" onClick={takePhoto} disabled={cameraState!=='ready'}>Ambil foto</button>}
  </div>
  <p className="catalog-photo-note">Foto dikirim ke Google untuk pencocokan dan dapat digunakan Google untuk meningkatkan layanan. OOTD tidak menyimpan foto.</p>
 </dialog></>;
}
