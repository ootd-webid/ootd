import {createClient} from '@supabase/supabase-js';
import {publicClient} from '../../../lib/catalog';
import {configured} from '../../../lib/supabase/config';
import {customCoverId,coverPath} from '../../../lib/outfit-cover';
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  if(!customCoverId('/sampul/'+id))return new Response(null,{status:404});
  if(!configured()||!process.env.SUPABASE_SECRET_KEY)return new Response(null,{status:503});
  // Check visibility with the anonymous client before using the private storage credential.
  const result=await publicClient().from('outfit_sets').select('id').eq('cover_url','/sampul/'+id).eq('status','active').limit(1);
  if(result.error)return new Response(null,{status:503});
  if(!result.data.length)return new Response(null,{status:404});
  const sb=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false}});
  const signed=await sb.storage.from('fashion-images').createSignedUrl(coverPath(id),120);
  return signed.data?new Response(null,{status:302,headers:{Location:signed.data.signedUrl,'Cache-Control':'private, no-store'}}):new Response(null,{status:404});
}
