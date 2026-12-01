import type {Product,Look} from '../lib/catalog-types';
import {visibleLooks} from '../lib/catalog-integrity';
import {parseStorefrontSettings,storefrontDefaults} from '../lib/storefront-config';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
type Category={id:string;name:string;slug:string};
export const emptyCatalog={...storefrontDefaults,categories:[] as Category[],products:[] as Product[],looks:[] as Look[],failed:false};
export type PublicCatalog=typeof emptyCatalog;
const cacheKey='ootd-public-catalog-v3',cacheLifetime=120_000;
export function readCatalogCache():PublicCatalog|null{
 if(!url||!key)return null;
 try{
  const e=JSON.parse(localStorage.getItem(cacheKey)||'null');
  if(e?.project===url&&Number.isFinite(e.saved)&&Date.now()>=e.saved&&Date.now()-e.saved<cacheLifetime&&Array.isArray(e.products)&&e.products.every((p:Product)=>typeof p.audience==='string')&&Array.isArray(e.categories))return {...emptyCatalog,...parseStorefrontSettings([{key:'hero_title',value:e.title},{key:'hero_description',value:e.description},{key:'affiliate_disclosure',value:e.disclosure}]),products:e.products,categories:e.categories};
  localStorage.removeItem(cacheKey);
 }catch{}
 return null;
}
function writeCatalogCache(data:PublicCatalog){
 try{const value=JSON.stringify({project:url,saved:Date.now(),products:data.products,categories:data.categories,title:data.title,description:data.description,disclosure:data.disclosure});if(value.length<=1_000_000)localStorage.setItem(cacheKey,value);else localStorage.removeItem(cacheKey);}catch{}
}
async function rows<T>(table:string,params:Record<string,string>){
 if(!url||!key)throw Error('Katalog belum dikonfigurasi.');
 const endpoint=new URL(url+'/rest/v1/'+table);
 endpoint.search=new URLSearchParams(params).toString();
 const response=await fetch(endpoint,{headers:{apikey:key},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('Katalog gagal dimuat.');
 const data:unknown=await response.json();
 if(!Array.isArray(data))throw Error('Data katalog tidak valid.');
 return data as T[];
}
const productFields='id,slug,name,price,category_id,audience,marketplace,note,sizes,colors,status,price_checked_at,created_at,reviews,video_path,video_paths,product_images(id,alt,position)';
function productPage(offset:number,limit:number){
 return rows<Omit<Product,'popularity'>>('products',{select:productFields,status:'in.(active,soldout)',order:'created_at.desc,id.asc',offset:String(offset),limit:String(limit)});
}
export async function loadSettings(){
 return parseStorefrontSettings(await rows<{key:string;value:unknown}>('settings',{select:'key,value',key:'in.(hero_title,hero_description,affiliate_disclosure)'}));
}
export async function loadLooks(products:Product[]){
 const looks:Look[]=[];
 for(let offset=0;;offset+=500){
  const data=await rows<Look>('outfit_sets',{select:'id,slug,title,description,cover_url,outfit_set_items(product_id,position,hotspot_x,hotspot_y)',order:'position.asc,id.asc',offset:String(offset),limit:'500'});
  looks.push(...data);if(data.length<500)break;
 }
 return visibleLooks(looks,products);
}
export async function loadCatalog(onFirst?:(data:PublicCatalog)=>void){
 if(!url||!key)return {...emptyCatalog,failed:true};
 const firstSize=12,nextSize=100;
 const settings=loadSettings().catch(()=>null);
 const [categories,first]=await Promise.all([rows<Category>('categories',{select:'id,name,slug',is_visible:'eq.true',order:'position.asc,id.asc'}),productPage(0,firstSize)]);
 const categoryIds=new Set(categories.map(c=>c.id)),products=new Map<string,Product>();
 const add=(page:Omit<Product,'popularity'>[])=>{for(const p of page)if(categoryIds.has(p.category_id)&&['active','soldout'].includes(p.status))products.set(p.id,{...p,popularity:0,product_images:[...p.product_images].sort((a,b)=>a.position-b.position)});};
 const snapshot=()=>({...emptyCatalog,categories,products:[...products.values()]});
 add(first);
 if(first.length===firstSize)onFirst?.(snapshot());
 let offset=first.length;
 if(first.length===firstSize)for(;;){const data=await productPage(offset,nextSize);add(data);offset+=data.length;if(data.length<nextSize)break;}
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
