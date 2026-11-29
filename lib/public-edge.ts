import {affiliateMarketplace} from './affiliate-marketplace';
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
export async function resolvePurchase(slug:string){
 if(!/^[a-z0-9][a-z0-9-]{0,250}$/i.test(slug))throw Error('Produk tidak valid.');
 const r=await request('/go/'+encodeURIComponent(slug));
 if(typeof r.url!=='string'||!affiliateMarketplace(r.url))throw Error('Tautan produk tidak tersedia.');
 return r.url;
}
