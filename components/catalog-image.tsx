'use client';
import {useEffect,useRef,useState} from 'react';
import {staticMode} from '../lib/site-paths';
import {edgeConfigured,resolvePhoto} from '../lib/public-edge';
export function useCatalogImage(path:string,priority=false){
 const ref=useRef<HTMLDivElement>(null),[resolved,setResolved]=useState({path:'',url:''}),[visible,setVisible]=useState(priority),[failed,setFailed]=useState(false);
 useEffect(()=>{if(!staticMode||visible||!path||!edgeConfigured)return;
  if(!ref.current||typeof IntersectionObserver==='undefined'){setVisible(true);return;}
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'200px'});
  observer.observe(ref.current);return()=>observer.disconnect();
 },[path,visible]);
 useEffect(()=>{if(!staticMode||!path||!edgeConfigured||!(visible||priority))return;
  let active=true;setFailed(false);resolvePhoto(path).then(url=>{if(active)setResolved({path,url});}).catch(()=>{if(active)setFailed(true);});return()=>{active=false;};
 },[path,visible,priority]);
 const src=staticMode?(resolved.path===path&&!failed?resolved.url:''):path;
 return {ref,src,fail:()=>setFailed(true)};
}
export function CatalogImage({path,alt,priority=false,lazy=true}:{path:string;alt:string;priority?:boolean;lazy?:boolean}){
 const {ref,src,fail}=useCatalogImage(path,priority);
 if(!staticMode)return path?<img className="product-photo" loading={lazy&&!priority?'lazy':'eager'} fetchPriority={priority?'high':'auto'} decoding="async" src={path} alt={alt}/>:<div className="missing-photo" aria-label={alt?'Foto belum tersedia':undefined} aria-hidden={!alt||undefined}>OOTD</div>;
 return <div ref={ref} className="catalog-image-frame">{src?<img className="product-photo" loading={lazy&&!priority?'lazy':'eager'} fetchPriority={priority?'high':'auto'} decoding="async" src={src} alt={alt} onError={staticMode?fail:undefined}/>:<div className="missing-photo" aria-label={alt?'Foto belum tersedia':undefined} aria-hidden={!alt||undefined}>OOTD</div>}</div>;
}
