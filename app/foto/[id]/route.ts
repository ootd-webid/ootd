import {createClient} from '@supabase/supabase-js';
import {publicClient} from '../../../lib/catalog';
import {configured} from '../../../lib/supabase/config';
import {z} from 'zod';
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  if(!z.uuid().safeParse(id).success)return new Response(null,{status:404});
  if(!configured())return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}});
  const {data,error}=await publicClient().from('product_images').select('product_id,url').eq('id',id).maybeSingle();
  if(error)return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}});
  if(!data || data.url!==data.product_id+'/'+id+'-1080.webp')return new Response(null,{status:404});
  if(!process.env.SUPABASE_SECRET_KEY)return new Response(null,{status:503});
  const storage=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false}});
  const path=new URL(req.url).searchParams.get('size')==='small'?data.url.replace('-1080.webp','-360.webp'):data.url;
  const result=await storage.storage.from('fashion-images').createSignedUrl(path,300);
  return result.data?new Response(null,{status:302,headers:{Location:result.data.signedUrl,'Cache-Control':'private, no-store'}}):new Response(null,{status:503});
}
