import {requireAdmin} from '../../../../../lib/admin-auth';
import {customCoverId,coverPath} from '../../../../../lib/outfit-cover';
import {z} from 'zod';
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
  const {sb}=await requireAdmin();const {id}=await params;
  if(!z.uuid().safeParse(id).success)return new Response(null,{status:404});
  let path:string;
  if(new URL(req.url).searchParams.get('custom')==='1'){
    if(!customCoverId('/sampul/'+id))return new Response(null,{status:404});
    const set=await sb.from('outfit_sets').select('id').eq('cover_url','/sampul/'+id).limit(1);
    if(set.error||!set.data.length)return new Response(null,{status:404});
    path=coverPath(id);
  }else{
    const image=await sb.from('product_images').select('url').eq('id',id).maybeSingle();
    if(!image.data)return new Response(null,{status:404});
    path=image.data.url;
  }
  const signed=await sb.storage.from('fashion-images').createSignedUrl(path,120);
  return signed.data?new Response(null,{status:302,headers:{Location:signed.data.signedUrl,'Cache-Control':'private, no-store'}}):new Response(null,{status:404});
}
