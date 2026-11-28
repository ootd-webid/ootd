import {requireAdmin} from '../../../../../lib/admin-auth';
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}){
  const {sb}=await requireAdmin();const {id}=await params;const image=await sb.from('product_images').select('url').eq('id',id).maybeSingle();
  if(!image.data)return new Response(null,{status:404});const signed=await sb.storage.from('fashion-images').createSignedUrl(image.data.url,120);
  return signed.data?new Response(null,{status:302,headers:{Location:signed.data.signedUrl,'Cache-Control':'private, no-store'}}):new Response(null,{status:404});
}
