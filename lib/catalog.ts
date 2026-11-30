import type {Audience} from '../supabase/functions/ootd-caption/audience';
import {visibleLooks} from './catalog-integrity';
import {metricsClient} from './metrics';
import 'server-only';
import {createClient} from '@supabase/supabase-js';
import {unstable_cache} from 'next/cache';
import {configured} from './supabase/config';
export function publicClient(){
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}
export type Product={audience?:Audience;reviews?:{source:string;stars:number;text:string}[];video_path?:string|null;id:string;slug:string;name:string;price:number;category_id:string;marketplace:string;note:string;sizes:string[];colors:string[];status:string;price_checked_at:string|null;created_at:string;popularity:number;product_images:{id:string;alt:string;position:number}[]};
export type Look={id:string;slug:string;title:string;description:string;cover_url:string|null;outfit_set_items:{product_id:string;position:number;hotspot_x:number|null;hotspot_y:number|null}[]};
const cached=unstable_cache(async()=>{
  const sb=publicClient();
  const products:Product[]=[];
  for(let offset=0;;offset+=500){
    const {data,error}=await sb.from('products').select('id,slug,name,price,category_id,audience,marketplace,note,sizes,colors,status,price_checked_at,created_at,reviews,video_path,product_images(id,alt,position)').order('created_at',{ascending:false}).order('id').range(offset,offset+499);
    if(error) throw error;
    products.push(...data.map(p=>({...p,popularity:0,product_images:p.product_images.sort((a,b)=>a.position-b.position)})));
    if(data.length<500)break;
  }
  const looks:Look[]=[];
  for(let offset=0;;offset+=500){
    const {data,error}=await sb.from('outfit_sets').select('id,slug,title,description,cover_url,outfit_set_items(product_id,position,hotspot_x,hotspot_y)').order('position').order('id').range(offset,offset+499);
    if(error)throw error;
    looks.push(...data);
    if(data.length<500)break;
  }
  const ranks=await metricsClient()?.rpc('ootd_popular_products');
  const counts=new Map<string,number>((ranks?.data??[]).map((r:{product_id:string;total:number})=>[r.product_id,r.total]));
  products.forEach(p=>{p.popularity=counts.get(p.id)??0;});
  return {products,looks:visibleLooks(looks,products),failed:false};
},['ootd-catalog-v1'],{revalidate:300,tags:['storefront']});
export async function getCatalog(){
  try{if(configured())return await cached();}catch{}
  return {products:[] as Product[],looks:[] as Look[],failed:true};
}
