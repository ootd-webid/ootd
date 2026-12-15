import {purchaseDestination,PurchaseError} from './purchase-navigation';
const base=process.env.NEXT_PUBLIC_OOTD_EDGE_URL||'';
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'';
const project=process.env.NEXT_PUBLIC_SUPABASE_URL||'';
export const edgeConfigured=!!base&&!!key&&!!project;
export function validSignedPhoto(value:unknown,origin=project){
 if(typeof value!=='string'||!origin)return false;
 try{const u=new URL(value);return u.origin===origin&&u.protocol==='https:'&&!u.username&&!u.password&&u.pathname.startsWith('/storage/v1/object/sign/fashion-images/')&&!!u.searchParams.get('token');}catch{return false;}
}
export function validPhotoRoute(path:string){return /^\/(?:foto|sampul)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\?size=small)?$/i.test(path);}
async function request(path:string){
 if(!edgeConfigured)throw Error('Layanan belum tersedia.');
 const response=await fetch(base+path,{headers:{apikey:key},credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Layanan sementara tidak tersedia.');
 return await response.json() as {url?:unknown;expires_in?:unknown};
}
const photos=new Map<string,{promise:Promise<string>;until:number}>();
const photoCacheKey='ootd-signed-photos-v1';
function savedPhotos():Record<string,{url:string;until:number}>{try{const raw=JSON.parse(sessionStorage.getItem(photoCacheKey)||'{}');return Object.fromEntries(Object.entries(raw).filter(([path,value])=>{const v=value as {url?:unknown;until?:number}|null;return validPhotoRoute(path)&&v&&typeof v.until==='number'&&v.until>Date.now()&&v.until<=Date.now()+300000&&validSignedPhoto(v.url);}).slice(-64)) as Record<string,{url:string;until:number}>;}catch{return {};}}
export function resolvePhoto(path:string){
 if(!validPhotoRoute(path))return Promise.reject(Error('Foto tidak valid.'));
 const old=photos.get(path);if(old&&old.until>Date.now())return old.promise;
 const saved=savedPhotos()[path];if(saved)return Promise.resolve(saved.url);
 const requested=Date.now();const entry={promise:Promise.resolve(''),until:requested+15000};
 entry.promise=request(path).then(r=>{
  if(typeof r.url!=='string'||!validSignedPhoto(r.url)||typeof r.expires_in!=='number'||!Number.isFinite(r.expires_in)||r.expires_in<1||r.expires_in>300)throw Error('Foto tidak valid.');
  entry.until=requested+Math.max(0,r.expires_in-20)*1000;
  if(entry.until>Date.now())try{const items=savedPhotos();delete items[path];items[path]={url:r.url,until:entry.until};sessionStorage.setItem(photoCacheKey,JSON.stringify(Object.fromEntries(Object.entries(items).slice(-64))));}catch{}
  return r.url;
 }).catch(e=>{if(photos.get(path)===entry)photos.delete(path);throw e;});
 if(photos.size>=256)photos.delete(photos.keys().next().value!);
 photos.set(path,entry);return entry.promise;
}
export async function resolvePurchase(slug:string,marketplace?:string,signal?:AbortSignal){
 if(!edgeConfigured)throw new PurchaseError('temporary');
 return purchaseDestination(slug,marketplace,async(path,cancel)=>{
  const controller=new AbortController();
  const abort=()=>controller.abort();cancel?.addEventListener('abort',abort,{once:true});
  if(cancel?.aborted)abort();
  const timer=setTimeout(abort,5000);
  try{
   const response=await fetch(base+path,{headers:{apikey:key},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
   if(response.status!==200){await response.body?.cancel().catch(()=>{});return {status:response.status};}
   const body=await response.json();return {status:response.status,url:body?.url};
  }finally{clearTimeout(timer);cancel?.removeEventListener('abort',abort);}
 },signal);
}

import {normalizeTrafficSource,trafficDisabled,trafficSources,type TrafficKind,type TrafficSource} from './traffic';
const sourceKey='ootd-traffic-source-v1',optOutKey='ootd-traffic-optout-v1';
let optedOut=false;
const recordedViews=new Set<string>();
export function trafficOptOut(){try{return optedOut||localStorage.getItem(optOutKey)==='1';}catch{return optedOut;}}
export function setTrafficOptOut(value:boolean){optedOut=value;try{if(value){localStorage.setItem(optOutKey,'1');sessionStorage.removeItem(sourceKey);}else localStorage.removeItem(optOutKey);}catch{}}
function sourceForPage():TrafficSource{
 const p=new URLSearchParams(location.search),tag=p.get('src')??p.get('utm_source');
 let sameSite=false;try{sameSite=!!document.referrer&&new URL(document.referrer).origin===location.origin;}catch{}
 if(!tag&&sameSite)try{const old=JSON.parse(sessionStorage.getItem(sourceKey)||'null');if(old&&Number.isFinite(old.at)&&Date.now()>=old.at&&Date.now()-old.at<30*60*1000&&trafficSources.includes(old.source))return old.source;}catch{}
 const source=normalizeTrafficSource(tag,sameSite?'':document.referrer);
 try{sessionStorage.setItem(sourceKey,JSON.stringify({source,at:Date.now()}));}catch{}
 return source;
}
export function recordTraffic(kind:TrafficKind,slug:string|null){
 if(!edgeConfigured||typeof window==='undefined'||location.origin!=='https://ootd.web.id'||trafficDisabled(navigator.doNotTrack,(navigator as Navigator&{globalPrivacyControl?:boolean}).globalPrivacyControl,trafficOptOut()?'1':null))return;
 if(slug!==null&&!/^[a-z0-9][a-z0-9-]{0,240}$/.test(slug))return;
 if(kind==='click'&&slug===null)return;
 if(kind==='view'){const id=slug??'/';if(recordedViews.has(id))return;recordedViews.add(id);}
 void fetch(base+'/metrics/event',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},credentials:'omit',cache:'no-store',keepalive:true,body:JSON.stringify({kind,slug,source:sourceForPage()})}).catch(()=>{});
}
