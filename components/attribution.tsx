import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {edgeConfigured,resolvePurchase,recordTraffic} from '../lib/public-edge';
import {PurchaseError,type PurchaseFailure} from '../lib/purchase-navigation';
const messages:Record<PurchaseFailure,string>={unavailable:'Tautan pembelian belum tersedia.',temporary:'Koneksi terganggu. Coba lagi.',invalid:'Tautan pembelian tidak valid.',cancelled:''};
export function AffiliateLink({slug,marketplace,className,children}:{slug:string;marketplace?:string;className?:string;children:ReactNode}){
 const [busy,setBusy]=useState(false),[error,setError]=useState<PurchaseFailure|null>(null);
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>{setBusy(false);setError(null);return()=>{const request=pending.current;pending.current=null;request?.abort();};},[slug,marketplace]);
 async function open(){
  if(pending.current||!edgeConfigured)return;
  const request=new AbortController();pending.current=request;setBusy(true);setError(null);
  try{
   const destination=await resolvePurchase(slug,marketplace,request.signal);
   // A closed product modal or changed destination must not navigate late.
   if(pending.current!==request||request.signal.aborted)return;
   recordTraffic('click',slug);location.assign(destination);
  }catch(e){if(pending.current===request&&!request.signal.aborted)setError(e instanceof PurchaseError?e.kind:'temporary');}
  finally{if(pending.current===request){pending.current=null;setBusy(false);}}
 }
 return <><button type="button" className={className} disabled={!edgeConfigured||busy} aria-busy={busy||undefined} onClick={open}>{busy?'Memuat…':children}</button>{error&&messages[error]&&<small role="alert">{messages[error]}</small>}</>;
}
