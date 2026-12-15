import type {Product,Look} from '../lib/catalog-types';
import {cardTitle} from '../lib/storefront-labels';
import {visibleLooks,purchasableLooks} from '../lib/catalog-integrity';
import {rankRelated} from '../lib/recommendations';
import {createSingleFlight} from '../lib/single-flight';
import {parseStorefrontSettings,storefrontDefaults} from '../lib/storefront-config';
import {categoryParams,settingParams,productParams,firstCatalogSize} from '../lib/public-catalog-fields';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
type Category={id:string;name:string;slug:string};
export const emptyCatalog={...storefrontDefaults,categories:[] as Category[],products:[] as Product[],looks:[] as Look[],failed:false};
export type PublicCatalog=typeof emptyCatalog&{initialReceived?:number};
const cacheKey='ootd-public-catalog-v3',cacheLifetime=120_000;
export function readCatalogCache():PublicCatalog|null{
 if(!url||!key)return null;
 try{
  const e=JSON.parse(localStorage.getItem(cacheKey)||'null');
  if(e?.project===url&&Number.isFinite(e.saved)&&Date.now()>=e.saved&&Date.now()-e.saved<cacheLifetime&&Array.isArray(e.products)&&e.products.every((p:Product)=>typeof p.audience==='string')&&Array.isArray(e.categories))return {...emptyCatalog,...parseStorefrontSettings([{key:'hero_title',value:e.title},{key:'hero_description',value:e.description},{key:'affiliate_disclosure',value:e.disclosure},{key:'quick_filters',value:e.quickFilters}]),products:e.products.map((p:Product)=>({...p,name:cardTitle(p.name)})),categories:e.categories};
  localStorage.removeItem(cacheKey);
 }catch{}
 return null;
}
function writeCatalogCache(data:PublicCatalog){
 try{const value=JSON.stringify({project:url,saved:Date.now(),products:data.products,categories:data.categories,title:data.title,description:data.description,disclosure:data.disclosure,quickFilters:data.quickFilters});if(value.length<=1_000_000)localStorage.setItem(cacheKey,value);else localStorage.removeItem(cacheKey);}catch{}
}
const publicReads=createSingleFlight<unknown[]>();
async function rows<T>(table:string,params:Record<string,string>){
 if(!url||!key)throw Error('Katalog belum dikonfigurasi.');
 const endpoint=new URL(url+'/rest/v1/'+table);
 endpoint.search=new URLSearchParams(params).toString();
 endpoint.searchParams.sort();
 return publicReads(endpoint.href,async()=>{
  const response=await fetch(endpoint,{headers:{apikey:key},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Katalog gagal dimuat.');
  const data:unknown=await response.json();
  if(!Array.isArray(data))throw Error('Data katalog tidak valid.');
  return data;
 }) as Promise<T[]>;
}
type ProductRow=Omit<Product,'popularity'>;
type SettingsRow={key:string;value:unknown};
type FirstPage={categories:Category[];products:ProductRow[];settings:SettingsRow[];received:number};
function productPage(offset:number,limit:number,slug?:string){
 return rows<ProductRow>('products',productParams(offset,limit,slug));
}
export async function loadSettings(){
 return parseStorefrontSettings(await rows<SettingsRow>('settings',settingParams));
}
async function edgeCatalog(slug?:string):Promise<FirstPage|null>{
 if(process.env.NEXT_PUBLIC_OOTD_CLOUDFLARE!=='1'||typeof location==='undefined'||location.origin!=='https://ootd.web.id')return null;
 try{
  const r=await fetch('/api/catalog'+(slug?'?slug='+encodeURIComponent(slug):''),{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(6500)});
  if(!r.ok)return null;const d=await r.json() as FirstPage;
  return Array.isArray(d.categories)&&Array.isArray(d.products)&&Array.isArray(d.settings)&&Number.isInteger(d.received)&&d.received>=d.products.length&&d.received<=(slug?1:firstCatalogSize)?d:null;
 }catch{return null;}
}
function asProduct(p:ProductRow):Product{return {...p,name:cardTitle(p.name),popularity:0,product_images:[...p.product_images].sort((a,b)=>a.position-b.position)};}
export function readInitialCatalog(slug:string|null):PublicCatalog|null{
 try{
  const node=document.getElementById('ootd-initial-catalog');if(!node)return null;
  const data=JSON.parse(node.textContent||'null') as FirstPage;node.remove();
  if(!data||!Array.isArray(data.categories)||!Array.isArray(data.products)||!Array.isArray(data.settings))return null;
  const ids=new Set(data.categories.map(c=>c.id));
  const products=data.products.filter(p=>ids.has(p.category_id)&&['active','soldout'].includes(p.status)&&(!slug||p.slug===slug)).map(asProduct);
  if(slug&&!products.length)return null;
  return {...emptyCatalog,...parseStorefrontSettings(data.settings),categories:data.categories,products,initialReceived:Number.isInteger(data.received)&&data.received>=products.length&&data.received<=firstCatalogSize?data.received:undefined};
 }catch{return null;}
}
export async function loadRelated(p:Product):Promise<Product[]>{
 const list=await rows<ProductRow>('products',{...productParams(0,24),status:'eq.active',category_id:'eq.'+p.category_id,id:'neq.'+p.id});
 return rankRelated(p,list.map(asProduct));
}
export async function loadProduct(slug:string):Promise<PublicCatalog>{
 if(!url||!key)return {...emptyCatalog,failed:true};
 if(!/^[a-z0-9][a-z0-9-]{0,240}$/.test(slug))return {...emptyCatalog};
 const edge=await edgeCatalog(slug);
 const [categories,products]=edge?[edge.categories,edge.products]:await Promise.all([rows<Category>('categories',categoryParams),productPage(0,1,slug)]);
 const ids=new Set(categories.map(c=>c.id));
 return {...emptyCatalog,categories,products:products.filter(p=>p.slug===slug&&ids.has(p.category_id)&&['active','soldout'].includes(p.status)).map(asProduct)};
}
export async function loadLooks(products:Product[],completeOnly=false){
 const looks:Look[]=[];
 for(let offset=0;;offset+=500){
  const data=await rows<Look>('outfit_sets',{select:'id,slug,title,description,cover_url,outfit_set_items(product_id,position,hotspot_x,hotspot_y)',order:'position.asc,id.asc',offset:String(offset),limit:'500'});
  looks.push(...data);if(data.length<500)break;
 }
 return visibleLooks(completeOnly?purchasableLooks(looks,products):looks,products);
}
export async function loadCatalog(onFirst?:(data:PublicCatalog)=>void,seed?:PublicCatalog){
 if(!url||!key)return {...emptyCatalog,failed:true};
 const firstSize=firstCatalogSize,nextSize=100;
 const initial=seed&&Number.isInteger(seed.initialReceived)&&seed.initialReceived!>=seed.products.length&&seed.initialReceived!<=firstSize?seed:undefined;
 const edge=initial?null:await edgeCatalog();
 const initialSettings=initial?{title:initial.title,description:initial.description,disclosure:initial.disclosure,recommendations:initial.recommendations,quickFilters:initial.quickFilters}:undefined;
 const settings=initialSettings?Promise.resolve(initialSettings):edge?Promise.resolve(parseStorefrontSettings(edge.settings)):loadSettings().catch(()=>null);
 const [categories,first]=initial?[initial.categories,initial.products]:edge?[edge.categories,edge.products]:await Promise.all([rows<Category>('categories',categoryParams),productPage(0,firstSize)]);
 const categoryIds=new Set(categories.map(c=>c.id)),products=new Map<string,Product>();
 const add=(page:ProductRow[])=>{for(const p of page)if(categoryIds.has(p.category_id)&&['active','soldout'].includes(p.status))products.set(p.id,asProduct(p));};
 const snapshot=()=>({...emptyCatalog,...(initialSettings??(edge?parseStorefrontSettings(edge.settings):{})),categories,products:[...products.values()]});
 add(first);
 const received=initial?.initialReceived??edge?.received??first.length;
 if(first.length)onFirst?.(snapshot());
 let offset=received;
 if(received===firstSize)for(;;){const data=await productPage(offset,nextSize);add(data);offset+=data.length;if(data.length<nextSize)break;}
 const result={...snapshot(),...(await settings??{})};writeCatalogCache(result);return result;
}
export function validVideoPath(path:string){return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm)$/i.test(path);}
export async function publicVideo(path:string){
 if(!url||!key||!validVideoPath(path))return '';
 const {createClient}=await import('@supabase/supabase-js');
 const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const result=await client.storage.from('product-videos').createSignedUrl(path,300);
 return result.data?.signedUrl??'';
}
