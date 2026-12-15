import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {edgeConfigured,resolvePurchase,recordTraffic} from '../lib/public-edge';
export function AffiliateLink({slug,marketplace,className,children}:{slug:string;marketplace?:string;className?:string;children:ReactNode}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 const pending=useRef<symbol|null>(null);
 useEffect(()=>{setBusy(false);setError(false);return()=>{pending.current=null;};},[slug,marketplace]);
 async function open(){
  if(pending.current||!edgeConfigured)return;
  const request=Symbol();pending.current=request;setBusy(true);setError(false);
  try{
   const destination=await resolvePurchase(slug,marketplace);
   // A closed product modal or changed destination must not navigate late.
   if(pending.current!==request)return;
   recordTraffic('click',slug);location.assign(destination);
  }catch{if(pending.current===request)setError(true);}
  finally{if(pending.current===request){pending.current=null;setBusy(false);}}
 }
 return <><button type="button" className={className} disabled={!edgeConfigured||busy} aria-busy={busy||undefined} onClick={open}>{busy?'Memuat…':children}</button>{error&&<small role="alert">Tautan tidak tersedia. Coba lagi.</small>}</>;
}
