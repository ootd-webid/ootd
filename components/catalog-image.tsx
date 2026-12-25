'use client';
import {useEffect,useRef,useState} from 'react';
import {edgeConfigured,resolvePhoto} from '../lib/public-edge';
import {createDecodedPhotoPool} from '../lib/decoded-photo-pool';
export function catalogCdnPhoto(path:string){
 return process.env.NEXT_PUBLIC_OOTD_CLOUDFLARE==='1'&&typeof location!=='undefined'&&location.origin==='https://ootd.web.id'&&/^\/foto\/[0-9a-f-]{36}(?:\?size=small)?$/i.test(path)?'/thumb/'+path.slice(6,42)+(path.endsWith('?size=small')?'':'?size=full'):'';
}
const decoded=createDecodedPhotoPool<HTMLImageElement>(async(url,lowPriority)=>{
 const img=new Image();img.decoding='async';img.fetchPriority=lowPriority?'low':'auto';img.src=url;
 await img.decode();return img;
});
const warming=new Map<string,Promise<void>>();
export async function warmCatalogPhoto(path:string){
 const active=warming.get(path);if(active)return active;
 // Bound signing/prefetch work too, not only decoded image retention.
 if(warming.size>=2)return;
 const task=(async()=>{
  const url=catalogCdnPhoto(path)||await resolvePhoto(path);
  await decoded.decode(new URL(url,location.href).href,true);
 })().finally(()=>warming.delete(path));
 warming.set(path,task);return task;
}
export function useCatalogImage(path:string,priority=false,nativeLoading=false){
 const ref=useRef<HTMLDivElement>(null),[resolved,setResolved]=useState({path:'',url:''}),[visible,setVisible]=useState(priority),[failed,setFailed]=useState(''),[cdnFailed,setCdnFailed]=useState('');
 const direct=catalogCdnPhoto(path),cdn=!!direct&&cdnFailed!==path;
 useEffect(()=>{if(visible||!path||!edgeConfigured||(cdn&&nativeLoading))return;
  if(!ref.current||typeof IntersectionObserver==='undefined'){setVisible(true);return;}
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'200px'});
  observer.observe(ref.current);return()=>observer.disconnect();
 },[path,visible,cdn,nativeLoading]);
 useEffect(()=>{if(cdn||!path||!edgeConfigured||!(visible||priority))return;
  let active=true;setFailed('');resolvePhoto(path).then(url=>{if(active)setResolved({path,url});}).catch(()=>{if(active)setFailed(path);});return()=>{active=false;};
 },[path,visible,priority,cdn]);
 const src=cdn?(visible||priority||nativeLoading?direct:''):(resolved.path===path&&failed!==path?resolved.url:'');
 return {ref,src,failed:failed===path&&!!path,fail:()=>{if(cdn){setCdnFailed(path);setVisible(true);}else setFailed(path);}};
}
export function CatalogImage({path,alt,priority=false,lazy=true,sizes,smooth=false,preview=false}:{path:string;alt:string;priority?:boolean;lazy?:boolean;sizes?:string;smooth?:boolean;preview?:boolean}){
 // Card candidates are deliberately thumbnail-only, including signed-URL fallback.
 const cardPath=sizes&&/^\/foto\/[0-9a-f-]{36}$/i.test(path)?path+'?size=small':path;
 const {ref,src,fail,failed}=useCatalogImage(cardPath,priority,true);
 const [shown,setShown]=useState({url:'',alt:'',path:''});
 // The small public derivative is already used by the catalog card. Request it only
 // for the initial modal frame, never for every full-screen gallery slide.
 const previewPath=preview&&smooth&&!shown.url&&/^\/foto\/[0-9a-f-]{36}$/i.test(cardPath)?cardPath+'?size=small':'';
 const small=useCatalogImage(previewPath,true);
 useEffect(()=>{if(!smooth||!src)return;let active=true;
  void decoded.decode(new URL(src,location.href).href).then(()=>{if(active)setShown({url:src,alt,path:cardPath});}).catch(()=>{if(active)fail();});
  return()=>{active=false;};
 },[src,alt,smooth,cardPath]);
 const initialPreview=!!previewPath&&!!small.src&&!shown.url;
 const display=smooth?(shown.url||(initialPreview?'':src)):src;
 const thumbnail=sizes&&display?display:undefined;
 const pending=smooth&&!!cardPath&&edgeConfigured&&shown.path!==cardPath&&!failed;
 return <div ref={ref} className="catalog-image-frame" aria-busy={pending||undefined}>{initialPreview?<img className="detail-preview-image" src={small.src} alt={alt} onError={small.fail}/>:display?<img className="product-photo" width={sizes?360:undefined} height={sizes?360:undefined} loading={lazy&&!priority?'lazy':'eager'} fetchPriority={priority?'high':'auto'} decoding="async" src={thumbnail||display} srcSet={thumbnail?thumbnail+' 360w':undefined} sizes={sizes} alt={smooth&&shown.url?shown.alt:alt} onError={()=>{if(!smooth||display===src){fail();}}}/>:<div className="missing-photo" role={alt?'img':undefined} aria-label={alt?'Foto belum tersedia':undefined} aria-hidden={!alt||undefined}>OOTD</div>}{pending&&<span className="photo-transition-status" role="status" aria-label="Memuat foto"><span aria-hidden="true"/></span>}{smooth&&failed&&shown.path!==cardPath&&!src&&<span className="photo-transition-error" role="status">Foto belum tersedia</span>}</div>;
}
