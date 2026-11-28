import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {handler,type Backend} from './handler.ts';
const env=(name:string)=>Deno.env.get(name)||'';
function named(name:string){try{return JSON.parse(env(name)).default||'';}catch{return '';}}
const url=env('SUPABASE_URL');
const key=named('SUPABASE_PUBLISHABLE_KEYS')||env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY');
const secret=named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY');
if(!url||!key||!secret)throw Error('Missing required runtime configuration');
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const anon=createClient(url,key,opts);
const admin=createClient(url,secret,opts);
const backend:Backend={
 async photo(id){const {data,error}=await anon.from('product_images').select('product_id,url').eq('id',id).maybeSingle();if(error)throw error;return data;},
 async cover(id){const {data,error}=await anon.from('outfit_sets').select('id').eq('cover_url','/sampul/'+id).eq('status','active').limit(1);if(error)throw error;return data.length>0;},
 async product(slug){const {data,error}=await anon.from('products').select('affiliate_url,marketplace').eq('slug',slug).eq('status','active').maybeSingle();if(error)throw error;return data;},
 async sign(path,seconds){const {data,error}=await admin.storage.from('fashion-images').createSignedUrl(path,seconds);if(error)return null;return data.signedUrl;}
};
Deno.serve(handler(key,backend));
