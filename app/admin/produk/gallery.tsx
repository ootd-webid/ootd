'use client';
import { useState,useTransition } from 'react';
import { uploadPhoto,reorderPhotos } from './gallery-actions';
type Photo={id:string;alt:string;src:string};
export function Gallery({id,photos}:{id:string;photos:Photo[]}) {
  const [message,setMessage]=useState('');
  const [busy,start]=useTransition();
  const [drag,setDrag]=useState('');
  function move(from:number,to:number) {
    if (busy || from<0 || to<0 || to>=photos.length || from===to) return;
    const ids=photos.map(p=>p.id);
    const order=[...ids];
    order.splice(to,0,order.splice(from,1)[0]);
    start(async()=>setMessage(await reorderPhotos(id,ids,order)||'Urutan foto disimpan.'));
  }
  return <section><h2>Foto produk</h2><ol className="product-gallery">{photos.map((p,i)=><li key={p.id} draggable={!busy}
    onDragStart={()=>setDrag(p.id)} onDragEnd={()=>setDrag('')} onDragOver={e=>e.preventDefault()} onDrop={()=>move(photos.findIndex(photo=>photo.id===drag),i)}>
    {p.src && <img src={p.src} alt={p.alt} width={108} height={144}/>}
    <span>{i===0?'Sampul':'Foto '+(i+1)}</span>
    <button type="button" disabled={busy||i===0} onClick={()=>move(i,i-1)} aria-label={'Majukan foto '+(i+1)}>←</button>
    <button type="button" disabled={busy||i===photos.length-1} onClick={()=>move(i,i+1)} aria-label={'Mundurkan foto '+(i+1)}>→</button>
  </li>)}</ol>
    {photos.length<6 && <form action={async form=>{
      const files=form.getAll('photos').filter((f):f is File=>f instanceof File && f.size>0);
      if (!files.length || files.length+photos.length>6) { setMessage('Pilih hingga '+(6-photos.length)+' foto.'); return; }
      start(async()=>{
        let saved=0;
        for(const file of files) {
          const data=new FormData(); data.set('photo',file);
          try { const error=await uploadPhoto(id,data); if(error){setMessage(saved+' foto disimpan. '+error);return;} }
          catch {setMessage(saved+' foto dikonfirmasi. Muat ulang untuk memeriksa galeri.');return;}
          saved++;
        }
        setMessage(saved+' foto disimpan.');
      });
    }}><label>Foto JPG, PNG, atau WebP (maks. 5 MB per foto)<input type="file" name="photos" multiple required accept="image/jpeg,image/png,image/webp"/></label>
    <button className="btn" disabled={busy}>Unggah foto</button></form>}
    <p role="status">{message}</p></section>;
}
