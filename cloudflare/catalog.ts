import config from '../config/public-project.json';
import {categoryParams,settingParams,productParams} from '../lib/public-catalog-fields';
import {readBoundedBody} from '../lib/bounded-body';
import {upstreamFetch} from './upstream';
import {validSlug} from './seo';

const ttl=30,maxBytes=1024*1024;
type EdgeCache=Pick<Cache,'match'|'put'>;
type Context={waitUntil(promise:Promise<unknown>):void};
function unavailable(status=503){return Response.json({error:'Katalog tidak tersedia'},{status,headers:{'Cache-Control':'no-store'}});}
function clientResponse(r:Response,head:boolean){
 const headers=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 return new Response(head?null:r.body,{status:200,headers});
}
export async function catalog(request:Request,ctx?:Context,cache:EdgeCache|undefined=(globalThis.caches as (CacheStorage&{default?:Cache})|undefined)?.default,fetcher:typeof fetch=upstreamFetch){
 const u=new URL(request.url),slug=u.searchParams.get('slug');
 if(!['GET','HEAD'].includes(request.method)||u.pathname!=='/api/catalog'||[...u.searchParams.keys()].some(k=>k!=='slug')||u.searchParams.getAll('slug').length>1||(slug!==null&&!validSlug(slug)))return unavailable(400);
 const canonical=new URL('/api/catalog',u.origin);if(slug)canonical.searchParams.set('slug',slug);
 const key=new Request(canonical,{method:'GET'});
 try{
  const hit=await cache?.match(key);
  const saved=Number(hit?.headers.get('x-ootd-cached-at'));
  if(hit?.ok&&saved>0&&Date.now()>=saved&&Date.now()-saved<ttl*1000)return clientResponse(hit,request.method==='HEAD');
 }catch{}
 async function rows(table:string,params:Record<string,string>){
  const url=new URL(config.url+'/rest/v1/'+table);url.search=new URLSearchParams(params).toString();
  const r=await fetcher(url.href,{headers:{apikey:config.publishableKey,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(5000)});
  if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error('Upstream unavailable');}
  const bytes=await readBoundedBody(r,maxBytes);if(!bytes)throw Error('Invalid upstream response');
  const value:unknown=JSON.parse(new TextDecoder().decode(bytes));if(!Array.isArray(value))throw Error('Invalid upstream response');return value;
 }
 try{
  const [categories,products,settings]=await Promise.all([rows('categories',categoryParams),rows('products',productParams(0,slug?1:undefined,slug??undefined)),slug?Promise.resolve([]):rows('settings',settingParams)]);
  const ids=new Set(categories.map(c=>c.id));
  const visible=products.filter(p=>ids.has(p.category_id)&&['active','soldout'].includes(p.status));
  const json=JSON.stringify({categories,products:visible,settings,received:products.length});
  if(new TextEncoder().encode(json).byteLength>maxBytes)return unavailable();
  const r=new Response(json,{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age='+ttl,'x-ootd-cached-at':String(Date.now())}});
  if(cache){const task=cache.put(key,r.clone()).catch(()=>{});if(ctx)ctx.waitUntil(task);else await task;}
  return clientResponse(r,request.method==='HEAD');
 }catch{return unavailable();}
}
