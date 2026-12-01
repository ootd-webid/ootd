import {useEffect,useState} from 'react';
import {z} from 'zod';
import {requireAdmin} from './auth';
import {encodePhoto,gallerySlot} from './photo';
import {ensureStorageSpace} from './storage-budget';
import {moveItem} from '../lib/admin-ui';
import {saveFile,socialJpeg,zipFiles} from './download-photos';
type Photo={id:string;position:number;url:string;alt:string;src:string};
export function Gallery({id,disabled=false,downloadOnly=false,onPhotos,onChange}:{id:string;disabled?:boolean;downloadOnly?:boolean;onPhotos?:(photos:Photo[])=>void;onChange?:()=>void}){
 const [photos,setPhotos]=useState<Photo[]>([]),[busy,setBusy]=useState(true),[msg,setMsg]=useState(''),[revision,reload]=useState(0),[ready,setReady]=useState(false),[drag,setDrag]=useState(''),[selected,setSelected]=useState<string[]>([]),[downloading,setDownloading]=useState(false);
 useEffect(()=>{let active=true;const urls:string[]=[];setBusy(true);setReady(false);setPhotos([]);
 (async()=>{if(!z.uuid().safeParse(id).success)throw Error('Produk tidak valid.');
 const sb=await requireAdmin();
 const r=await sb.from('product_images').select('id,position,url,alt').eq('product_id',id).order('position');
 if(r.error)throw Error('Galeri gagal dimuat.');
 const next:Photo[]=[];
 for(const p of r.data){
  let src='';
  if(z.uuid().safeParse(p.id).success&&p.url===id+'/'+p.id+'-1080.webp'){
   const image=await sb.storage.from('fashion-images').download(p.url.replace(/-1080\.webp$/,'-360.webp'));
   if(image.data&&active){src=URL.createObjectURL(image.data);urls.push(src);}
  }
  if(!active)return;
  next.push({...p,src});
 }
 if(active){setPhotos(next);setSelected(old=>old.filter(id=>next.some(p=>p.id===id)));onPhotos?.(next);setReady(true);}
 })().catch(()=>{if(active)setMsg('Galeri gagal dimuat. Periksa koneksi dan sesi.');}).finally(()=>{if(active)setBusy(false);});
 return()=>{active=false;urls.forEach(u=>URL.revokeObjectURL(u));};
 },[id,revision]);
 async function move(from:number,to:number){
  if(busy||disabled||!ready)return;const previous=photos.map(p=>p.id),ordered=moveItem(previous,from,to);if(ordered===previous)return;
  setBusy(true);setMsg('');
  try{const sb=await requireAdmin();const r=await sb.rpc('reorder_product_images',{product:id,previous_ids:previous,ordered_ids:ordered});if(r.error)throw Error('Urutan berubah atau gagal disimpan.');setMsg('Urutan foto disimpan.');}
  catch(e){setMsg(e instanceof Error?e.message:'Urutan gagal disimpan.');}finally{reload(n=>n+1);setBusy(false);}
 }
 async function upload(files:File[]){
  if(busy||disabled||!ready||!files.length)return;
  if(files.length+photos.length>10){setMsg('Maksimal sepuluh foto per produk.');return;}
  setBusy(true);setMsg('');let saved=0;
  try{
   for(const file of files){
    const sb=await requireAdmin();
    const [product,slots]=await Promise.all([sb.from('products').select('name').eq('id',id).is('deleted_at',null).maybeSingle(),sb.from('product_images').select('position').eq('product_id',id)]);
    if(product.error||!product.data||slots.error)throw Error('Produk atau galeri tidak tersedia.');
    const slot=gallerySlot(slots.data.map(p=>p.position));if(slot===undefined)throw Error('Maksimal sepuluh foto.');
    const blobs=await encodePhoto(file),imageId=crypto.randomUUID(),prefix=id+'/'+imageId;
    await ensureStorageSpace(blobs.reduce((sum,b)=>sum+b.size,0));
    const bucket=sb.storage.from('fashion-images'),uploaded:string[]=[];
    for(const [index,width] of [360,1080].entries()){
     const path=prefix+'-'+width+'.webp',r=await bucket.upload(path,blobs[index],{contentType:'image/webp',upsert:false});
     if(r.error){if(uploaded.length)await bucket.remove(uploaded);throw Error('Foto gagal diunggah.');}uploaded.push(path);
    }
    const r=await sb.from('product_images').insert({id:imageId,product_id:id,url:uploaded[1],position:slot,alt:product.data.name});
    if(r.error){if(r.error.code&&/^\d{5}$/.test(r.error.code))await bucket.remove(uploaded);throw Error('Foto gagal dikonfirmasi. Muat ulang sebelum mengunggah kembali.');}
    saved++;
   }
   setMsg(saved+' foto disimpan.');onChange?.();
  }catch(e){setMsg(saved+' foto dikonfirmasi. '+(e instanceof Error?e.message:'Unggah gagal.'));}
  finally{reload(n=>n+1);setBusy(false);}
 }
 async function download(){
  if(downloading||busy||!ready||!selected.length)return;setDownloading(true);setMsg('Menyiapkan foto kualitas tinggi…');
  try{
   const sb=await requireAdmin();const files=[];const chosen=photos.filter(p=>selected.includes(p.id));
   for(const p of chosen){if(!z.uuid().safeParse(p.id).success||p.url!==id+'/'+p.id+'-1080.webp')throw Error('Foto tidak valid.');const r=await sb.storage.from('fashion-images').download(p.url);if(r.error||!r.data)throw Error('Foto gagal diunduh.');const jpeg=await socialJpeg(r.data);files.push({name:'ootd-'+(photos.indexOf(p)+1)+'-'+p.id.slice(0,8)+'.jpg',data:new Uint8Array(await jpeg.arrayBuffer())});}
   if(files.length===1)saveFile(new Blob([new Uint8Array(files[0].data)],{type:'image/jpeg'}),files[0].name);else saveFile(zipFiles(files),'ootd-'+id.slice(0,8)+'-foto.zip');
   setMsg(files.length+' foto siap disimpan.');
  }catch(e){setMsg(e instanceof Error?e.message:'Foto gagal diunduh.');}finally{setDownloading(false);}
 }
 return <section className="panel"><div className="section-head"><h2>Foto produk</h2><span>{photos.length}/10 foto</span></div>
 {busy&&<p role="status">Memproses galeri…</p>}{msg&&<p role="status">{msg}</p>}
 <ol className="product-gallery">{photos.map((p,i)=><li key={p.id} draggable={!busy&&!disabled&&!downloadOnly} onDragStart={()=>setDrag(p.id)} onDragEnd={()=>setDrag('')} onDragOver={e=>e.preventDefault()} onDrop={()=>{if(!downloadOnly)void move(photos.findIndex(p=>p.id===drag),i);}}>
 {p.src?<img src={p.src} alt={p.alt} width={108} height={144}/>:<span>Foto tidak tersedia</span>}<span>{i===0?'Sampul':'Foto '+(i+1)}</span><label className="check gallery-select"><input type="checkbox" aria-label={'Pilih foto '+(i+1)} checked={selected.includes(p.id)} disabled={busy||downloading} onChange={e=>setSelected(old=>e.target.checked?[...old,p.id]:old.filter(x=>x!==p.id))}/>Pilih</label>
 {!downloadOnly&&<><button type="button" disabled={busy||disabled||i===0} onClick={()=>void move(i,i-1)} aria-label={'Majukan foto '+(i+1)}>←</button><button type="button" disabled={busy||disabled||i===photos.length-1} onClick={()=>void move(i,i+1)} aria-label={'Mundurkan foto '+(i+1)}>→</button></>}</li>)}</ol>
 {photos.length>0&&<div className="chips"><label className="check"><input type="checkbox" checked={selected.length===photos.length} disabled={busy||downloading} onChange={e=>setSelected(e.target.checked?photos.map(p=>p.id):[])}/>Pilih semua</label><button type="button" className="btn alt" disabled={busy||downloading||!selected.length} onClick={()=>void download()}>{downloading?'Menyiapkan…':'Unduh '+selected.length+' foto'}</button></div>}
 {!downloadOnly&&ready&&photos.length<10&&<form className="product-form" onSubmit={e=>{e.preventDefault();const files=new FormData(e.currentTarget).getAll('photos').filter((f):f is File=>f instanceof File&&f.size>0);e.currentTarget.reset();void upload(files);}}><label>Foto JPG, PNG, WebP · maksimal 5 MB per foto<input name="photos" type="file" multiple required accept="image/jpeg,image/png,image/webp" disabled={busy||disabled}/></label><button className="btn" disabled={busy||disabled}>Unggah foto</button></form>}
 <button className="btn alt" disabled={busy||disabled} onClick={()=>reload(n=>n+1)}>Muat ulang galeri</button></section>;
}
