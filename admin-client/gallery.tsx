import {useEffect,useRef,useState} from 'react';
import {Icon} from './studio-icons';
import {MediaProgress,type MediaProgressState} from './media-progress';
import {photoPaths,editedPhotoAlt} from '../lib/media-edit';
import {z} from 'zod';
import {requireAdmin} from './auth';
import {mediaFingerprint} from '../lib/media-dedup';
import {encodePhoto,gallerySlot,maxBytes,snapshotPhoto} from './photo';
import {maxProductPhotos} from '../lib/media-library';
import {ensureStorageSpace} from './storage-budget';
import {moveItem} from '../lib/admin-ui';
import {saveFile,zipFiles} from './download-photos';
import {masterBucket,photoMasterPath,mediaExtension} from '../lib/media-master';
import {downloadProductMaster} from './drive-archive';
import {masterDownloadSummary} from '../lib/drive-master-download';
type Photo={id:string;position:number;url:string;alt:string;src:string};
export function Gallery({id,disabled=false,downloadOnly=false,allowDownload=true,onPhotos,onChange,onBusy}:{id:string;disabled?:boolean;downloadOnly?:boolean;allowDownload?:boolean;onPhotos?:(photos:Photo[])=>void;onChange?:()=>void;onBusy?:(busy:boolean)=>void}){
 const [photos,setPhotos]=useState<Photo[]>([]),[busy,setBusy]=useState(true),[msg,setMsg]=useState(''),[revision,reload]=useState(0),[ready,setReady]=useState(false),[drag,setDrag]=useState(''),[selected,setSelected]=useState<string[]>([]),[downloading,setDownloading]=useState(false);
 const uploadLock=useRef(false);
 const [progress,setProgress]=useState<MediaProgressState|null>(null),[confirm,setConfirm]=useState<Photo[]|null>(null),[editing,setEditing]=useState<{photo:Photo;alt:string}|null>(null);
 useEffect(()=>{onBusy?.(busy||downloading);},[busy,downloading,onBusy]);
 useEffect(()=>()=>onBusy?.(false),[onBusy]);
 useEffect(()=>{let active=true;setBusy(true);setReady(false);setPhotos([]);
 (async()=>{if(!z.uuid().safeParse(id).success)throw Error('Produk tidak valid.');
 const sb=await requireAdmin();
 const r=await sb.from('product_images').select('id,position,url,alt').eq('product_id',id).order('position');
 if(r.error)throw Error('Galeri gagal dimuat.');
 const valid=r.data.filter(p=>z.uuid().safeParse(p.id).success&&p.url===id+'/'+p.id+'-1080.webp');
 const signed=valid.length?await sb.storage.from('fashion-images').createSignedUrls(valid.map(p=>p.url.replace(/-1080\.webp$/,'-360.webp')),3600):null;
 if(!active)return;
 const thumbnails=new Map(valid.map((p,i)=>[p.id,signed?.data?.[i]?.signedUrl??'']));
 const next:Photo[]=r.data.map(p=>({...p,src:thumbnails.get(p.id)??''}));
 if(active){setPhotos(next);setSelected(old=>old.filter(id=>next.some(p=>p.id===id)));onPhotos?.(next);setReady(true);}
 })().catch(()=>{if(active)setMsg('Galeri gagal dimuat. Periksa koneksi dan sesi.');}).finally(()=>{if(active)setBusy(false);});
 return()=>{active=false;};
 },[id,revision]);
 async function move(from:number,to:number){
  if(busy||disabled||!ready)return;const previous=photos.map(p=>p.id),ordered=moveItem(previous,from,to);if(ordered===previous)return;
  setBusy(true);setMsg('');
  try{const sb=await requireAdmin();const r=await sb.rpc('reorder_product_images',{product:id,previous_ids:previous,ordered_ids:ordered});if(r.error)throw Error('Urutan berubah atau gagal disimpan.');setMsg('Urutan foto disimpan.');}
  catch(e){setMsg(e instanceof Error?e.message:'Urutan gagal disimpan.');}finally{reload(n=>n+1);setBusy(false);}
 }
 async function upload(files:File[]){
  if(uploadLock.current||busy||disabled||!ready||!files.length)return;
  if(files.length+photos.length>maxProductPhotos){setMsg('Maksimal 60 foto per produk.');return;}
  uploadLock.current=true;setBusy(true);setMsg('');let saved=0,duplicates=0,processed=0;
  const rejected:string[]=[];
  const rejectionSummary=()=>rejected.length?' '+rejected.length+' foto dilewati: '+rejected.slice(0,4).join(' · ')+(rejected.length>4?' · dan lainnya.':''):'';
  const confirmedHashes=new Set<string>();
  const phase=(label:string,working=true)=>setProgress({label,done:processed,total:files.length,working});
  try{
   for(const source of files){
    let file:Blob, fingerprint:string, blobs:Blob[];
    try{
     phase('Membaca dan mengompres foto '+(processed+1)+' dari '+files.length+'…');
     file=await snapshotPhoto(source);
     fingerprint=await mediaFingerprint(file,maxBytes);
     if(confirmedHashes.has(fingerprint)){duplicates++;processed++;continue;}
     blobs=await encodePhoto(file);
    }catch(e){rejected.push(source.name+': '+(e instanceof Error?e.message:'Foto tidak dapat diproses.'));processed++;continue;}
    const sb=await requireAdmin();
    const [product,slots]=await Promise.all([sb.from('products').select('name').eq('id',id).is('deleted_at',null).maybeSingle(),sb.from('product_images').select('position').eq('product_id',id)]);
    if(product.error||!product.data||slots.error)throw Error('Produk atau galeri tidak tersedia.');
    const slot=gallerySlot(slots.data.map(p=>p.position));if(slot===undefined)throw Error('Maksimal 60 foto.');
    const imageId=crypto.randomUUID(),prefix=id+'/'+imageId;
    await ensureStorageSpace(file.size+blobs.reduce((sum,b)=>sum+b.size,0));
    const bucket=sb.storage.from('fashion-images'),uploaded:string[]=[];
    const master=sb.storage.from(masterBucket),masterPath=photoMasterPath(id,{id:imageId,url:prefix+'-1080.webp'});
    phase('Menyimpan master foto '+(saved+1)+'…');
    const original=await master.upload(masterPath,file,{contentType:file.type,upsert:false});if(original.error)throw Error('Master foto gagal disimpan.');
    for(const [index,width] of [360,1080].entries()){
     phase('Mengunggah foto '+(saved+1)+' · '+width+' px…');
     const path=prefix+'-'+width+'.webp',r=await bucket.upload(path,blobs[index],{contentType:'image/webp',upsert:false});
     if(r.error){if(uploaded.length)await bucket.remove(uploaded);await master.remove([masterPath]);throw Error('Foto gagal diunggah.');}uploaded.push(path);
    }
    phase('Menyimpan foto '+(saved+1)+'…');
    const r=await sb.from('product_images').insert({id:imageId,product_id:id,url:uploaded[1],position:slot,alt:product.data.name});
    if(r.error){if(r.error.code&&/^[0-9A-Z]{5}$/.test(r.error.code)){await bucket.remove(uploaded);await master.remove([masterPath]);}throw Error('Foto gagal dikonfirmasi. Muat ulang sebelum mengunggah kembali.');}
    confirmedHashes.add(fingerprint);saved++;processed++;phase('Foto tersimpan');
   }
   setMsg(saved+' foto disimpan.'+(duplicates?' '+duplicates+' file identik dilewati.':'')+rejectionSummary());
  }catch(e){setMsg(saved+' foto dikonfirmasi. '+(e instanceof Error?e.message:'Unggah gagal.')+rejectionSummary()+' Foto tersisa belum diproses.');}
  finally{if(saved)onChange?.();setProgress(null);reload(n=>n+1);setBusy(false);uploadLock.current=false;}
 }
 async function remove(chosen:Photo[]){
  if(busy||disabled||downloadOnly||!ready||!chosen.length)return;
  setBusy(true);setConfirm(null);setMsg('');let removed=0,cleanupFailed=false;
  try{const sb=await requireAdmin();for(const p of chosen){const paths=photoPaths(id,p);const r=await sb.from('product_images').delete().eq('product_id',id).eq('id',p.id).eq('url',p.url).select('id').single();if(r.error||r.data?.id!==p.id)throw Error('Foto berubah atau tidak dapat dihapus. Muat ulang.');removed++;try{const result=await sb.storage.from('fashion-images').remove(paths);if(result.error)cleanupFailed=true;/* Keep original staging until archive worker verifies Google Drive. */}catch{cleanupFailed=true;}}setMsg(removed+' foto dihapus.'+(cleanupFailed?' Sebagian file storage belum berhasil dibersihkan.':''));}
  catch(e){setMsg(removed+' foto dihapus. '+(e instanceof Error?e.message:'Penghapusan gagal.'));}finally{if(removed)onChange?.();reload(n=>n+1);setBusy(false);}
 }
 async function saveAlt(){
  if(!editing||busy||disabled||downloadOnly)return;setBusy(true);setMsg('');
  try{const sb=await requireAdmin();const alt=editedPhotoAlt(editing.photo.alt,editing.alt);const r=await sb.from('product_images').update({alt}).eq('product_id',id).eq('id',editing.photo.id).eq('alt',editing.photo.alt).select('id').single();if(r.error||r.data?.id!==editing.photo.id)throw Error('Foto berubah atau gagal disimpan. Muat ulang.');setEditing(null);setMsg('Teks foto disimpan.');onChange?.();reload(n=>n+1);}catch(e){setMsg(e instanceof Error?e.message:'Edit foto gagal.');}finally{setBusy(false);}
 }
 async function download(){
  if(!allowDownload||downloading||busy||!ready||!selected.length)return;setDownloading(true);setMsg('Menyiapkan foto kualitas tinggi…');
  try{
   const sb=await requireAdmin();const files=[];const chosen=photos.filter(p=>selected.includes(p.id));
   let legacy=0,drive=0,staging=0;
   for(const p of chosen){const original=await downloadProductMaster(sb,id,p.id,'photo',photoMasterPath(id,p));let blob=original.blob;if(original.source==='drive')drive++;else if(original.source==='staging')staging++;
    if(!blob||!mediaExtension(blob.type)){const r=await sb.storage.from('fashion-images').download(p.url);if(r.error||!r.data)throw Error('Foto gagal diunduh.');blob=r.data;legacy++;}
    const extension=mediaExtension(blob.type)??'webp';files.push({name:'ootd-'+(photos.indexOf(p)+1)+'-'+p.id.slice(0,8)+'.'+extension,data:new Uint8Array(await blob.arrayBuffer()),blob});
   }
   if(files.length===1)saveFile(files[0].blob,files[0].name);else saveFile(zipFiles(files),'ootd-'+id.slice(0,8)+'-foto.zip');
   setMsg(files.length+' foto siap disimpan. '+masterDownloadSummary(drive,staging,legacy));

  }catch(e){setMsg(e instanceof Error?e.message:'Foto gagal diunduh.');}finally{setDownloading(false);}
 }
 return <section className="panel"><div className="section-head"><h2>Foto produk</h2><span>{photos.length}/{maxProductPhotos} foto</span></div>
 <MediaProgress value={progress}/>{busy&&!progress&&<p role="status">Memproses galeri…</p>}{msg&&<p role="status">{msg}</p>}
 {confirm&&<div className="media-confirm" role="group" aria-label="Konfirmasi hapus foto"><strong>Hapus {confirm.length} foto?</strong><p>Foto akan dihapus dari galeri dan penyimpanan. Jadwal konten yang memakai foto ini mungkin perlu ditinjau.</p><div className="chips"><button type="button" className="btn media-danger" disabled={busy||disabled} onClick={()=>void remove(confirm)}>Ya, hapus foto</button><button type="button" className="btn alt" onClick={()=>setConfirm(null)}>Batal</button></div></div>}
 {editing&&<div className="media-confirm" role="group" aria-label="Edit teks foto"><label>Teks alternatif foto<input aria-label="Teks alternatif foto" maxLength={200} value={editing.alt} onChange={e=>setEditing({...editing,alt:e.target.value})}/></label><div className="chips"><button type="button" className="btn" disabled={busy||disabled||!editing.alt.trim()} onClick={()=>void saveAlt()}>Simpan teks foto</button><button type="button" className="btn alt" onClick={()=>setEditing(null)}>Batal edit</button></div></div>}
 <ol className="product-gallery">{photos.map((p,i)=><li key={p.id} draggable={!busy&&!disabled&&!downloadOnly&&!downloading&&!confirm&&!editing} onDragStart={()=>setDrag(p.id)} onDragEnd={()=>setDrag('')} onDragOver={e=>e.preventDefault()} onDrop={()=>{if(!downloadOnly)void move(photos.findIndex(p=>p.id===drag),i);}}>
 {p.src?<img src={p.src} alt={p.alt} width={108} height={144} loading="lazy" decoding="async"/>:<span>Foto tidak tersedia</span>}<span>{i===0?'Sampul':'Foto '+(i+1)}</span><label className="check gallery-select"><input type="checkbox" aria-label={'Pilih foto '+(i+1)} checked={selected.includes(p.id)} disabled={busy||downloading} onChange={e=>setSelected(old=>e.target.checked?[...old,p.id]:old.filter(x=>x!==p.id))}/>Pilih</label>
 {!downloadOnly&&<><button type="button" disabled={busy||disabled||i===0} onClick={()=>void move(i,i-1)} aria-label={'Majukan foto '+(i+1)}>←</button><button type="button" disabled={busy||disabled||i===photos.length-1} onClick={()=>void move(i,i+1)} aria-label={'Mundurkan foto '+(i+1)}>→</button><button type="button" className="studio-icon" title="Edit teks foto" aria-label={'Edit foto '+(i+1)} disabled={busy||disabled||downloading} onClick={()=>{setConfirm(null);setEditing({photo:p,alt:p.alt.replace(/^Visual AI:\\s*/, '')});}}><Icon name="edit"/></button><button type="button" className="studio-icon media-delete" title="Hapus foto" aria-label={'Hapus foto '+(i+1)} disabled={busy||disabled||downloading} onClick={()=>{setEditing(null);setConfirm([p]);}}><Icon name="trash"/></button></>}</li>)}</ol>
 {photos.length>0&&<div className="chips"><label className="check"><input type="checkbox" checked={selected.length===photos.length} disabled={busy||downloading} onChange={e=>setSelected(e.target.checked?photos.map(p=>p.id):[])}/>Pilih semua</label>{allowDownload&&<button type="button" className="btn alt" disabled={busy||downloading||!selected.length} onClick={()=>void download()}>{downloading?'Menyiapkan…':'Unduh '+selected.length+' foto'}</button>}{!downloadOnly&&<button type="button" className="btn alt media-delete" disabled={busy||disabled||downloading||!selected.length} onClick={()=>{setEditing(null);setConfirm(photos.filter(p=>selected.includes(p.id)));}}>Hapus pilihan</button>}</div>}
 {!downloadOnly&&ready&&photos.length<maxProductPhotos&&<form className="product-form" onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const picker=form.elements.namedItem('photos') as HTMLInputElement|null;const files=Array.from(picker?.files??[]);void upload(files).finally(()=>{if(picker)picker.value='';});}}><label>Foto JPG, PNG, WebP · maksimal 5 MB per foto<input name="photos" type="file" multiple required accept="image/jpeg,image/png,image/webp" disabled={busy||disabled}/></label><button className="btn" disabled={busy||disabled}>Unggah foto</button></form>}
 <button className="btn alt" disabled={busy||disabled} onClick={()=>reload(n=>n+1)}>Muat ulang galeri</button></section>;
}
