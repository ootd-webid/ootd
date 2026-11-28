'use client';
import {useActionState,useState} from 'react';
import {saveLook} from './actions';
import type {Look} from '../../../lib/catalog';
type Item={id:string;name:string;product_images:{id:string}[]};
export function OutfitEditor({set,products}:{set?:Look&{status:string};products:Item[]}){
  const [message,action,busy]=useActionState(saveLook,'');
  const [ids,choose]=useState(set?.outfit_set_items.map(i=>i.product_id)??[]);
  const [cover,pickCover]=useState(set?.cover_url?.split('/').pop()??'');
  const [focused,focus]=useState('');const [search,find]=useState('');
  const [points,place]=useState<Record<string,{x:number,y:number}>>(Object.fromEntries((set?.outfit_set_items??[]).filter(i=>i.hotspot_x!==null&&i.hotspot_y!==null).map(i=>[i.product_id,{x:i.hotspot_x!,y:i.hotspot_y!}])));
  return <form action={action} className="product-form panel"><input type="hidden" name="id" value={set?.id??''}/><label>Judul set<input required name="title" defaultValue={set?.title}/></label><label>Deskripsi<textarea name="description" defaultValue={set?.description}/></label>
  <fieldset><legend>Produk dalam set</legend><input placeholder="Cari produk" aria-label="Cari produk untuk set" value={search} onChange={e=>find(e.target.value)}/>{products.filter(p=>p.name.toLowerCase().includes(search.toLowerCase())).map(p=><label className="check" key={p.id}><input type="checkbox" checked={ids.includes(p.id)} onChange={e=>choose(e.target.checked?[...ids,p.id]:ids.filter(id=>id!==p.id))}/>{p.name}</label>)}</fieldset>{ids.map(id=><input type="hidden" key={id} name="items" value={id}/>)}
  <label>Foto sampul<select name="cover" required value={cover} onChange={e=>pickCover(e.target.value)}><option value="">Pilih foto</option>{products.filter(p=>ids.includes(p.id)).flatMap(p=>p.product_images.map((img,i)=><option value={img.id} key={img.id}>{p.name} · Foto {i+1}</option>))}</select></label>
  {cover&&<><label>Tempatkan titik untuk<select value={focused} onChange={e=>focus(e.target.value)}><option value="">Pilih produk</option>{products.filter(p=>ids.includes(p.id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><div className="look-image" onClick={e=>{if(!ids.includes(focused))return;const box=e.currentTarget.getBoundingClientRect();place({...points,[focused]:{x:Math.round(100*(e.clientX-box.left)/box.width),y:Math.round(100*(e.clientY-box.top)/box.height)}});}}><img alt="Foto untuk penempatan titik" src={'/admin/outfit-set/foto/'+cover}/>{ids.filter(id=>points[id]).map(id=><span className="hotspot" key={id} style={{left:points[id].x+'%',top:points[id].y+'%'}}>+</span>)}</div></>}
  {products.filter(p=>ids.includes(p.id)).map(p=><fieldset key={p.id}><legend>{p.name}</legend>{(['x','y'] as const).map(axis=><label key={axis}>{axis==='x'?'Horizontal (%)':'Vertikal (%)'}<input name={axis+'-'+p.id} type="number" min={0} max={100} value={points[p.id]?.[axis]??''} onChange={e=>{const next={...points};if(e.target.value==='')delete next[p.id];else next[p.id]={...points[p.id]??{x:50,y:50},[axis]:Number(e.target.value)};place(next);}}/></label>)}</fieldset>)}
  <label>Status<select name="status" defaultValue={set?.status??'draft'}><option value="draft">Draf</option><option value="active">Tayang</option><option value="hidden">Tersembunyi</option></select></label>{message&&<p role="alert">{message}</p>}<button className="btn" disabled={busy}>Simpan set</button></form>;
}
