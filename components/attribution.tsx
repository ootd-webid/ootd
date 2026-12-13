import {useState} from 'react';
import type {ReactNode} from 'react';
import {edgeConfigured,resolvePurchase,recordTraffic} from '../lib/public-edge';
export function AffiliateLink({slug,marketplace,className,children}:{slug:string;marketplace?:string;className?:string;children:ReactNode}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 return <><button type="button" className={className} disabled={!edgeConfigured||busy} onClick={async()=>{if(busy)return;setBusy(true);setError(false);try{const destination=await resolvePurchase(slug,marketplace);recordTraffic('click',slug);location.assign(destination);}catch{setError(true);}finally{setBusy(false);}}}>{busy?'Memuat…':children}</button>{error&&<small role="alert">Tautan tidak tersedia. Coba lagi.</small>}</>;
}
