'use client';
import {useEffect,useRef,useState} from 'react';
import {edgeConfigured,resolvePhoto} from '../lib/public-edge';
export function catalogCdnPhoto(path:string){
 return process.env.NEXT_PUBLIC_OOTD_CLOUDFLARE==='1'&&typeof location!=='undefined'&&location.origin==='https://ootd.web.id'&&/^\/foto\/[0-9a-f-]{36}(?:\?size=small)?$/i.test(path)?'/thumb/'+path.slice(6,42)+(path.endsWith('?size=small')?'':'?size=full'):'';
}
const warmed=new Map<string,HTMLImageElement>();
export async function warmCatalogPhoto(path:string){
 if(warmed.has(path))return;
 const url=catalogCdnPhoto(path)||await resolvePhoto(path);
 if(warmed.has(path))return;
 const img=new Image();img.decoding='async';img.src=url;warmed.set(path,img);
 if(warmed.size>8)warmed.delete(warmed.keys().next().value!);
 try{await img.decode();}catch{if(warmed.get(path)===img)warmed.delete(path);}
}
export function useCatalogImage(path:string,priority=false,nativeLoading=false){
 const ref=useRef<HTMLDivElement>(null),[resolved,setResolved]=useState({path:'',url:''}),[visible,setVisible]=useState(priority),[failed,setFailed]=useState(false),[cdnFailed,setCdnFailed]=useState('');
 const direct=catalogCdnPhoto(path),cdn=!!direct&&cdnFailed!==path;
 useEffect(()=>{if(visible||!path||!edgeConfigured||(cdn&&nativeLoading))return;
  if(!ref.current||typeof IntersectionObserver==='undefined'){setVisible(true);return;}
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'200px'});
  observer.observe(ref.current);return()=>observer.disconnect();
 },[path,visible,cdn,nativeLoading]);
 useEffect(()=>{if(cdn||!path||!edgeConfigured||!(visible||priority))return;
  let active=true;setFailed(false);resolvePhoto(path).then(url=>{if(active)setResolved({path,url});}).catch(()=>{if(active)setFailed(true);});return()=>{active=false;};
 },[path,visible,priority,cdn]);
 const src=cdn?(visible||priority||nativeLoading?direct:''):(resolved.path===path&&!failed?resolved.url:'');
 return {ref,src,fail:()=>{if(cdn){setCdnFailed(path);setVisible(true);}else setFailed(true);}};
}
export function CatalogImage({path,alt,priority=false,lazy=true,sizes,smooth=false}:{path:string;alt:string;priority?:boolean;lazy?:boolean;sizes?:string;smooth?:boolean}){
 // Card candidates are deliberately thumbnail-only, including signed-URL fallback.
 const cardPath=sizes&&/^\/foto\/[0-9a-f-]{36}$/i.test(path)?path+'?size=small':path;
 const {ref,src,fail}=useCatalogImage(cardPath,priority,true);
 const [shown,setShown]=useState({url:'',alt:''});
 useEffect(()=>{if(!smooth||!src)return;let active=true;const img=new Image();img.src=src;void img.decode().then(()=>{if(active)setShown({url:src,alt});}).catch(()=>{if(active)fail();});return()=>{active=false;};},[src,alt,smooth]);
 const display=smooth?(shown.url||src):src;
 const thumbnail=sizes&&display?display:undefined;
 return <div ref={ref} className="catalog-image-frame">{display?<img className="product-photo" width={sizes?360:undefined} height={sizes?360:undefined} loading={lazy&&!priority?'lazy':'eager'} fetchPriority={priority?'high':'auto'} decoding="async" src={thumbnail||display} srcSet={thumbnail?thumbnail+' 360w':undefined} sizes={sizes} alt={smooth&&shown.url?shown.alt:alt} onError={fail}/>:<div className="missing-photo" role={alt?'img':undefined} aria-label={alt?'Foto belum tersedia':undefined} aria-hidden={!alt||undefined}>OOTD</div>}</div>;
}
