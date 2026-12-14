'use client';
import {useEffect,useRef,useState} from 'react';
import {edgeConfigured,resolvePhoto} from '../lib/public-edge';
export function catalogCdnPhoto(path:string){
 return process.env.NEXT_PUBLIC_OOTD_CLOUDFLARE==='1'&&typeof location!=='undefined'&&location.origin==='https://ootd.web.id'&&/^\/foto\/[0-9a-f-]{36}(?:\?size=small)?$/i.test(path)?'/thumb/'+path.slice(6,42)+(path.endsWith('?size=small')?'':'?size=full'):'';
}
const warmed=new Map<string,{img:HTMLImageElement;until:number}>();
function rememberDecoded(path:string,img:HTMLImageElement){
 warmed.delete(path);warmed.set(path,{img,until:Date.now()+60000});
 if(warmed.size>8)warmed.delete(warmed.keys().next().value!);
}
const warming=new Map<string,Promise<void>>();
export async function warmCatalogPhoto(path:string){
 const old=warmed.get(path);if(old&&old.until>Date.now())return;
 const active=warming.get(path);if(active)return active;
 const task=(async()=>{
  const url=catalogCdnPhoto(path)||await resolvePhoto(path);
  const img=new Image();img.decoding='async';img.fetchPriority='low';img.src=url;
  const entry={img,until:Date.now()+60000};warmed.set(path,entry);
  if(warmed.size>8)warmed.delete(warmed.keys().next().value!);
  try{await img.decode();}catch{if(warmed.get(path)===entry)warmed.delete(path);}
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
  const cached=warmed.get(cardPath);
  const same=cached&&cached.until>Date.now()&&cached.img.src===new URL(src,location.href).href;
  const img=same?cached.img:new Image();
  if(!same){img.decoding='async';img.src=src;}
  void img.decode().then(()=>{if(active){rememberDecoded(cardPath,img);setShown({url:src,alt,path:cardPath});}}).catch(()=>{if(active){fail();}});
  return()=>{active=false;};
 },[src,alt,smooth,cardPath]);
 const initialPreview=!!previewPath&&!!small.src&&!shown.url;
 const display=smooth?(shown.url||(initialPreview?'':src)):src;
 const thumbnail=sizes&&display?display:undefined;
 const pending=smooth&&!!cardPath&&edgeConfigured&&shown.path!==cardPath&&!failed;
 return <div ref={ref} className="catalog-image-frame" aria-busy={pending||undefined}>{initialPreview?<img className="detail-preview-image" src={small.src} alt={alt} onError={small.fail}/>:display?<img className="product-photo" width={sizes?360:undefined} height={sizes?360:undefined} loading={lazy&&!priority?'lazy':'eager'} fetchPriority={priority?'high':'auto'} decoding="async" src={thumbnail||display} srcSet={thumbnail?thumbnail+' 360w':undefined} sizes={sizes} alt={smooth&&shown.url?shown.alt:alt} onError={()=>{if(!smooth||display===src){fail();}}}/>:<div className="missing-photo" role={alt?'img':undefined} aria-label={alt?'Foto belum tersedia':undefined} aria-hidden={!alt||undefined}>OOTD</div>}{pending&&<span className="photo-transition-status" role="status" aria-label="Memuat foto"><span aria-hidden="true"/></span>}{smooth&&failed&&shown.path!==cardPath&&!src&&<span className="photo-transition-error" role="status">Foto belum tersedia</span>}</div>;
}
