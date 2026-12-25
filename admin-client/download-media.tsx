import {useEffect,useRef,useState} from 'react';
import {requireAdmin} from './auth';
import {Icon} from './studio-icons';
import {downloadProductMaster} from './drive-archive';
import {masterDownloadSummary} from '../lib/drive-master-download';
import {mediaExtension,photoMasterPath,videoMasterPath} from '../lib/media-master';
import {photoPaths,validOwnedVideo} from '../lib/media-edit';
import {productVideos,maxProductPhotos} from '../lib/media-library';
import {saveFile,zipFiles} from './download-photos';
import {prepareVideo} from './video';
import {mp4Download} from '../lib/mp4-download';

type Asset={kind:'photo'|'video';id:string;path:string;label:string;preview?:string};
const key=(a:Asset)=>a.kind+':'+a.id;
function validBlob(blob:Blob|null,kind:Asset['kind']){
 return !!blob&&blob.size>0&&blob.size<=25*1024*1024&&!!mediaExtension(blob.type)&&blob.type.startsWith(kind==='photo'?'image/':'video/');
}
export function DownloadMedia({id}:{id:string}){
 const [assets,setAssets]=useState<Asset[]>([]),[selected,setSelected]=useState<string[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(false),[revision,reload]=useState(0);
 const mounted=useRef(true),lock=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  let active=true;setLoading(true);setAssets([]);setSelected([]);setMessage('');setError(false);
  (async()=>{
   const sb=await requireAdmin();
   const [photos,product]=await Promise.all([sb.from('product_images').select('id,url,position').eq('product_id',id).order('position'),sb.from('products').select('video_path,video_paths').eq('id',id).is('deleted_at',null).single()]);
   if(photos.error||product.error||!product.data)throw Error('Media produk gagal dimuat. Coba lagi.');
   const next:Asset[]=[];
   for(const [index,p] of photos.data.slice(0,maxProductPhotos).entries()){
    photoPaths(id,p);
    next.push({kind:'photo',id:p.id,path:p.url,label:index===0?'Foto 1 · Sampul':'Foto '+(index+1)});
   }
   for(const [index,path] of productVideos(product.data).entries()){
    if(!validOwnedVideo(id,path))throw Error('Jalur video produk tidak valid.');
    next.push({kind:'video',id:path.split('/')[1].replace(/\.(mp4|webm)$/,''),path,label:'Video '+(index+1)});
   }
   if(!active)return;
   setAssets(next);setSelected(next.map(key));setLoading(false);
   // Thumbnails are optional. Never fetch full videos just to show the selection.
   const photosOnly=next.filter(a=>a.kind==='photo');
   if(photosOnly.length){
    const signed=await sb.storage.from('fashion-images').createSignedUrls(photosOnly.map(a=>a.path.replace(/-1080\.webp$/,'-360.webp')),3600);
    if(active&&!signed.error){
     const previews=new Map(photosOnly.map((a,i)=>[key(a),signed.data?.[i]?.signedUrl??'']));
     setAssets(old=>old.map(x=>({...x,preview:previews.get(key(x))||x.preview})));
    }
   }
  })().catch(e=>{if(active){setError(true);setMessage(e instanceof Error?e.message:'Media gagal dimuat.');}}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[id,revision]);
 const chosen=assets.filter(a=>selected.includes(key(a)));
 async function download(){
  if(lock.current||loading||!chosen.length)return;
  lock.current=true;setBusy(true);setError(false);setMessage('Menyiapkan media…');
  try{
   const sb=await requireAdmin(),files:{name:string;blob:Blob;data?:Uint8Array}[]=[];
   let drive=0,staging=0,legacy=0,converted=0,mp4Fallback=0;
   for(const [index,a] of chosen.entries()){
    if(!mounted.current)return;
    setMessage('Menyiapkan '+(index+1)+'/'+chosen.length+' media…');
    const master=a.kind==='photo'?photoMasterPath(id,{id:a.id,url:a.path}):videoMasterPath(id,a.path);
    const original=await downloadProductMaster(sb,id,a.id,a.kind,master);
    let blob=original.blob;
    if(validBlob(blob,a.kind)){if(original.source==='drive')drive++;else if(original.source==='staging')staging++;}
    else{
     const result=await sb.storage.from(a.kind==='photo'?'fashion-images':'product-videos').download(a.path);
     if(result.error||!validBlob(result.data,a.kind))throw Error(a.label+' tidak dapat diunduh. Coba lagi.');
     blob=result.data;legacy++;
    }
    if(!blob)throw Error(a.label+' tidak tersedia.');
    if(a.kind==='video'){
     if(blob.type==='video/webm')setMessage('Menyiapkan MP4 '+(index+1)+'/'+chosen.length+'…');
     const result=await mp4Download(blob,source=>prepareVideo(source,true),a.path.endsWith('.mp4')?async()=>{const r=await sb.storage.from('product-videos').download(a.path);return r.error?null:r.data;}:undefined);
     blob=result.blob;if(result.converted)converted++;if(result.fallback)mp4Fallback++;
    }
    files.push({name:'ootd-'+a.kind+'-'+a.id+'.'+(a.kind==='video'?'mp4':mediaExtension(blob.type)),blob});
   }
   if(!mounted.current)return;
   if(files.length===1)saveFile(files[0].blob,files[0].name);
   else{
    const entries=[];
    for(const f of files)entries.push({name:f.name,data:new Uint8Array(await f.blob.arrayBuffer())});
    if(!mounted.current)return;
    saveFile(zipFiles(entries),'ootd-'+id.slice(0,8)+'-media.zip');
   }
   setMessage(files.length+' media siap diunduh. '+masterDownloadSummary(drive,staging,legacy)+(converted?' '+converted+' video dikonversi ke MP4.':'')+(mp4Fallback?' '+mp4Fallback+' video menggunakan MP4 versi etalase.':''));
  }catch(e){if(mounted.current){setError(true);setMessage(e instanceof Error?e.message:'Unduhan gagal. Coba lagi.');}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 return <section className="download-media" aria-label="Pilihan media">
  {loading?<p role="status">Memuat media…</p>:!assets.length?<p>{error?'Media belum dapat dimuat.':'Belum ada foto atau video.'}</p>:<>
   <div className="download-media-toolbar"><label><input type="checkbox" checked={selected.length===assets.length} disabled={busy} onChange={e=>setSelected(e.target.checked?assets.map(key):[])}/> Pilih semua</label><small>{assets.filter(a=>a.kind==='photo').length} foto · {assets.filter(a=>a.kind==='video').length} video</small></div>
   {(['photo','video'] as const).map(kind=>{
    const items=assets.filter(a=>a.kind===kind);if(!items.length)return null;
    return <div key={kind} className="download-media-group"><h3>{kind==='photo'?'Foto':'Video'}</h3><div className="download-media-grid">{items.map(a=><label className="download-media-tile" key={key(a)}><span className="download-media-preview">{a.preview?<img src={a.preview} alt="" loading="lazy" decoding="async"/>:kind==='video'?<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="m10 8 6 4-6 4z" fill="currentColor" stroke="none"/></svg>:<Icon name="image"/>}<input type="checkbox" aria-label={'Pilih '+a.label} checked={selected.includes(key(a))} disabled={busy} onChange={e=>setSelected(old=>e.target.checked?[...old,key(a)]:old.filter(v=>v!==key(a)))}/></span><span>{a.label}</span></label>)}</div></div>;
   })}
   <button type="button" className="btn download-media-action" disabled={busy||!chosen.length} onClick={()=>void download()}><Icon name="download"/>{busy?'Menyiapkan…':'Unduh '+chosen.length+' media'+(chosen.length>1?' (ZIP)':'')}</button>
  </>}
  {message&&<p className="download-media-message" role={error?'alert':'status'}>{message}</p>}
  {!loading&&error&&!assets.length&&<button type="button" className="btn alt" onClick={()=>reload(n=>n+1)}>Coba lagi</button>}
 </section>;
}
