'use client';
import {useActionState,useEffect,useState} from 'react';
import {saveLook} from './actions';
import type {Look} from '../../../lib/catalog';
import {customCoverId,validCoverFile} from '../../../lib/outfit-cover';
type Item={id:string;name:string;product_images:{id:string}[]};
type Point={x:number;y:number};
export function OutfitEditor({set,products}:{set?:Look&{status:string};products:Item[]}){
  const [message,action,busy]=useActionState(saveLook,'');
  const existingCustom=customCoverId(set?.cover_url);
  const [ids,choose]=useState(set?.outfit_set_items.filter(i=>products.some(p=>p.id===i.product_id)).sort((a,b)=>a.position-b.position).map(i=>i.product_id)??[]);
  const [mode,setMode]=useState<'product'|'custom'>(existingCustom?'custom':'product');
  const [cover,pickCover]=useState(set?.cover_url?.startsWith('/foto/')?set.cover_url.slice(6):'');
  const [file,setFile]=useState<File|null>(null);
  const [preview,setPreview]=useState('');
  const [fileError,setFileError]=useState('');
  const [focused,focus]=useState('');const [search,find]=useState('');
  const [title,setTitle]=useState(set?.title??'');
  const [description,setDescription]=useState(set?.description??'');
  const [status,setStatus]=useState(set?.status??'draft');
  const [points,place]=useState<Record<string,Point>>(Object.fromEntries((set?.outfit_set_items??[]).filter(i=>i.hotspot_x!==null&&i.hotspot_y!==null).map(i=>[i.product_id,{x:i.hotspot_x!,y:i.hotspot_y!}])));
  useEffect(()=>{
    if(!file){setPreview('');return;}
    const url=URL.createObjectURL(file);setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  const missingCount=(set?.outfit_set_items??[]).filter(i=>!products.some(p=>p.id===i.product_id)).length;
  const selected=ids.flatMap(id=>products.filter(p=>p.id===id));
  const coverOptions=selected.flatMap(p=>p.product_images.map((img,i)=>({id:img.id,label:p.name+' · Foto '+(i+1)})));
  const source=mode==='custom'?(preview||(existingCustom?'/admin/outfit-set/foto/'+existingCustom+'?custom=1':'')):(coverOptions.some(i=>i.id===cover)?'/admin/outfit-set/foto/'+cover:'');
  function toggle(id:string,checked:boolean){
    choose(old=>checked?[...old,id]:old.filter(v=>v!==id));
    if(!checked){
      if(products.find(p=>p.id===id)?.product_images.some(i=>i.id===cover)){pickCover('');if(mode==='product')place({});}
      else place(old=>{const next={...old};delete next[id];return next;});
      if(focused===id)focus('');
    }
  }
  function move(id:string,delta:number){
    choose(old=>{const next=[...old],i=next.indexOf(id),j=i+delta;if(i<0||j<0||j>=next.length)return old;[next[i],next[j]]=[next[j],next[i]];return next;});
  }
  return <form action={form=>{if(file&&mode==='custom')form.set('cover_file',file);action(form);}} className="product-form panel">
    <input type="hidden" name="id" value={set?.id??''}/>
    <label>Judul set<input required maxLength={150} name="title" value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label>Deskripsi<textarea name="description" maxLength={1500} value={description} onChange={e=>setDescription(e.target.value)}/></label>
    <fieldset><legend>Produk dalam set ({ids.length}/50)</legend>{missingCount>0&&<p role="status">{missingCount} produk yang tidak tersedia dikeluarkan dari pilihan. Periksa set sebelum menyimpan.</p>}
      <input placeholder="Cari produk" aria-label="Cari produk untuk set" value={search} onChange={e=>find(e.target.value)}/>
      <div className="outfit-product-picker">{products.filter(p=>p.name.toLowerCase().includes(search.toLowerCase())).map(p=><label className="check" key={p.id}><input type="checkbox" disabled={!ids.includes(p.id)&&ids.length>=50} checked={ids.includes(p.id)} onChange={e=>toggle(p.id,e.target.checked)}/>{p.name}</label>)}</div>
    </fieldset>
    {ids.map(id=><input type="hidden" key={id} name="items" value={id}/>)}
    {selected.length>0&&<fieldset><legend>Urutan item</legend>{selected.map((p,i)=><div className="outfit-order" key={p.id}><span>{i+1}. {p.name}</span><button type="button" className="btn alt" aria-label={'Naikkan '+p.name} disabled={i===0} onClick={()=>move(p.id,-1)}>↑</button><button type="button" className="btn alt" aria-label={'Turunkan '+p.name} disabled={i===selected.length-1} onClick={()=>move(p.id,1)}>↓</button></div>)}</fieldset>}
    <label>Sumber sampul<select name="cover_mode" value={mode} onChange={e=>{setMode(e.target.value==='custom'?'custom':'product');place({});focus('');}}><option value="product">Foto produk</option><option value="custom">Upload foto sendiri</option></select></label>
    {mode==='product'?<label>Foto sampul<select name="cover" required value={coverOptions.some(i=>i.id===cover)?cover:''} onChange={e=>{pickCover(e.target.value);place({});}}><option value="">Pilih foto</option>{coverOptions.map(i=><option value={i.id} key={i.id}>{i.label}</option>)}</select></label>:<>
      <input type="hidden" name="cover" value=""/>
      <label>Upload sampul (JPG, PNG, WebP; maks. 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const next=e.target.files?.[0];if(!next)return;if(!validCoverFile(next)){setFileError('Gunakan JPG, PNG atau WebP maksimal 5 MB.');e.target.value='';return;}setFile(next);setFileError('');place({});}}/></label>
      {file&&<p role="status">{file.name} siap diunggah.</p>}{fileError&&<p role="alert">{fileError}</p>}
    </>}
    {source&&<fieldset><legend>Hotspot produk</legend><label>Tempatkan titik untuk<select value={focused} onChange={e=>focus(e.target.value)}><option value="">Pilih produk</option>{selected.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <div className="look-image outfit-cover-preview" onClick={e=>{if(!ids.includes(focused))return;const box=e.currentTarget.getBoundingClientRect();if(!box.width||!box.height)return;place(old=>({...old,[focused]:{x:Math.max(0,Math.min(100,Math.round(100*(e.clientX-box.left)/box.width))),y:Math.max(0,Math.min(100,Math.round(100*(e.clientY-box.top)/box.height)))}}));}}><img alt="Foto untuk penempatan titik" src={source}/>{selected.filter(p=>points[p.id]).map(p=><span className="hotspot" key={p.id} style={{left:points[p.id].x+'%',top:points[p.id].y+'%'}} aria-hidden="true">+</span>)}</div>
      {selected.map(p=><fieldset key={p.id}><legend>{p.name}</legend>{(['x','y'] as const).map(axis=><label key={axis}>{axis==='x'?'Horizontal (%)':'Vertikal (%)'}<input name={axis+'-'+p.id} type="number" min={0} max={100} value={points[p.id]?.[axis]??''} onChange={e=>{const value=e.target.value;place(old=>{const next={...old};if(value==='')delete next[p.id];else next[p.id]={...old[p.id]??{x:50,y:50},[axis]:Number(value)};return next;});}}/></label>)}</fieldset>)}
    </fieldset>}
    <label>Status<select name="status" value={status} onChange={e=>setStatus(e.target.value)}><option value="draft">Draf</option><option value="active">Tayang</option><option value="hidden">Tersembunyi</option></select></label>
    {message&&<p role="alert">{message}</p>}<button className="btn" disabled={busy||selected.length<2||!source}>{busy?'Menyimpan…':'Simpan set'}</button>
  </form>;
}
