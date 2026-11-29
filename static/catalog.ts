import {createClient} from '@supabase/supabase-js';
import type {Product,Look} from '../lib/catalog';
import {visibleLooks} from '../lib/catalog-integrity';
import {parseStorefrontSettings,storefrontDefaults} from '../lib/storefront-config';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
type Category={id:string;name:string;slug:string};
export const emptyCatalog={...storefrontDefaults,categories:[] as Category[],products:[] as Product[],looks:[] as Look[],failed:false};
function anonymousClient(){
  if(!url||!key)throw Error('Katalog belum dikonfigurasi.');
  return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}
async function readProducts(sb:ReturnType<typeof anonymousClient>){
  const products:Product[]=[];
  for(let offset=0;;offset+=500){
    const {data,error}=await sb.from('products').select('id,slug,name,price,category_id,marketplace,note,sizes,colors,status,price_checked_at,created_at,reviews,video_path,product_images(id,alt,position)').order('created_at',{ascending:false}).order('id').range(offset,offset+499);
    if(error)throw Error('Produk gagal dimuat.');
    products.push(...data.map(p=>({...p,popularity:0,product_images:p.product_images.sort((a,b)=>a.position-b.position)})));
    if(data.length<500)break;
  }
  return products;
}
export async function loadSettings(){
  const {data,error}=await anonymousClient().from('settings').select('key,value').in('key',['hero_title','hero_description','affiliate_disclosure']);
  if(error)throw error;
  return parseStorefrontSettings(data);
}
export async function loadLooks(products:Product[]){
  const sb=anonymousClient(),looks:Look[]=[];
  for(let offset=0;;offset+=500){
    const {data,error}=await sb.from('outfit_sets').select('id,slug,title,description,cover_url,outfit_set_items(product_id,position,hotspot_x,hotspot_y)').order('position').order('id').range(offset,offset+499);
    if(error)throw Error('Outfit gagal dimuat.');
    looks.push(...data);
    if(data.length<500)break;
  }
  return visibleLooks(looks,products);
}
export async function loadCatalog(){
  if(!url||!key)return {...emptyCatalog,failed:true};
  const sb=anonymousClient();
  // Independent requests must not wait for each other or for optional outfit data.
  const [categories,products]=await Promise.all([
    sb.from('categories').select('id,name,slug').eq('is_visible',true).order('position').order('id'),
    readProducts(sb)
  ]);
  if(categories.error)throw Error('Etalase gagal dimuat.');
  const categoryIds=new Set(categories.data.map(c=>c.id));
  const visible=products.filter(p=>categoryIds.has(p.category_id)&&['active','soldout'].includes(p.status));
  return {...emptyCatalog,categories:categories.data,products:visible,failed:false};
}

export async function publicVideo(path:string){
 if(!url||!key||!/^[-a-f0-9]{36}\/[-a-f0-9]{36}\.(mp4|webm)$/i.test(path))return '';
 const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const result=await client.storage.from('product-videos').createSignedUrl(path,300);
 return result.data?.signedUrl??'';
}
