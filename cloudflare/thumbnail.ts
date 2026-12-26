import {readBoundedBody} from '../lib/bounded-body';
import config from '../config/public-project.json';
import {upstreamFetch} from './upstream';
const ttl=300_000,browserTtl=3600,smallMaxBytes=512*1024,fullMaxBytes=2*1024*1024;
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type EdgeCache=Pick<Cache,'match'|'put'>;
type Context={waitUntil(promise:Promise<unknown>):void};
function unavailable(status=404){return new Response(null,{status,headers:{'Cache-Control':'no-store'}});}
function browserResponse(response:Response,request:Request){
 const headers=new Headers(response.headers),remaining=Math.max(0,browserTtl-Math.floor(Math.max(0,Date.now()-Number(headers.get('x-ootd-cached-at')))/1000));
 headers.delete('x-ootd-cached-at');headers.set('Cache-Control','public, max-age='+remaining+', must-revalidate');
 const etag=headers.get('ETag'),condition=request.headers.get('If-None-Match');
 const unchanged=!!etag&&!!condition&&condition.split(',').some(tag=>{const value=tag.trim();return value==='*'||value.replace(/^W\//,'')===etag;});
 if(unchanged||request.method==='HEAD'){void response.body?.cancel().catch(()=>{});return new Response(null,{status:unchanged?304:200,headers});}
 return new Response(response.body,{status:200,headers});
}
export async function thumbnail(request:Request,id:string,ctx?:Context,cache:EdgeCache|undefined=(globalThis.caches as (CacheStorage&{default?:Cache})|undefined)?.default,fetcher:typeof fetch=upstreamFetch){
 if(!idPattern.test(id))return unavailable();
 id=id.toLowerCase();
 const search=new URL(request.url).search;
 if(search&&search!=='?size=full')return unavailable();
 const full=search==='?size=full',size=full?1080:360,maxBytes=full?fullMaxBytes:smallMaxBytes;
 const key=new Request(new URL('/thumb/'+id.toLowerCase()+(full?'?size=full':''),request.url),{method:'GET'});
 try{
  const hit=await cache?.match(key);
  const saved=Number(hit?.headers.get('x-ootd-cached-at'));
  if(hit?.ok&&saved>0&&Date.now()>=saved&&Date.now()-saved<ttl)return browserResponse(hit,request);
 }catch{}
 try{
  const signed=await fetcher(config.url+'/functions/v1/ootd-public/foto/'+id+(full?'':'?size=small'),{headers:{apikey:config.publishableKey},redirect:'manual',signal:AbortSignal.timeout(5000)});
  if(!signed.ok){await signed.body?.cancel().catch(()=>{});return unavailable(signed.status===404?404:503);}
  const {url,expires_in}=await signed.json() as {url:string;expires_in:number};
  const target=new URL(url);
  if(target.origin!==config.url||target.protocol!=='https:'||target.username||target.password||!target.pathname.startsWith('/storage/v1/object/sign/fashion-images/')||!target.pathname.endsWith('/'+id+'-'+size+'.webp')||!target.searchParams.get('token')||!Number.isFinite(expires_in)||expires_in<60||expires_in>300)return unavailable(503);
  const result=await fetcher(target.href,{redirect:'manual',signal:AbortSignal.timeout(5000)});
  if(!result.ok||result.headers.get('content-type')?.split(';')[0]!=='image/webp'){await result.body?.cancel().catch(()=>{});return unavailable(503);}
  const bytes=await readBoundedBody(result,maxBytes);
  if(!bytes)return unavailable(503);
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const etag='"'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')+'"';
  const response=new Response(bytes,{headers:{'Content-Type':'image/webp','Cache-Control':'public, max-age=300','ETag':etag,'x-ootd-cached-at':String(Date.now())}});
  if(cache){const save=cache.put(key,response.clone()).catch(()=>{});if(ctx)ctx.waitUntil(save);else await save;}
  return browserResponse(response,request);
 }catch{return unavailable(503);}
}
