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
 async traffic(kind,slug,source){const {data,error}=await admin.rpc('ootd_record_traffic',{kind,slug,channel:source});if(error)throw Error('traffic_write');return data===true;},
 async photo(id){const {data,error}=await anon.from('product_images').select('product_id,url').eq('id',id).maybeSingle();if(error)throw error;return data;},
 async cover(id){const {data,error}=await anon.from('outfit_sets').select('id').eq('cover_url','/sampul/'+id).eq('status','active').limit(1);if(error)throw error;return data.length>0;},
 async product(slug){const {data,error}=await anon.from('products').select('affiliate_url,marketplace').eq('slug',slug).eq('status','active').maybeSingle();if(error)throw error;return data;},
 async seo(offset,slug){
  if(slug){const {data,error}=await anon.from('products').select('slug,name,note,product_images(id,position)').eq('slug',slug).in('status',['active','soldout']).limit(1);if(error)throw error;return data;}
  const {data,error}=await anon.from('products').select('slug').in('status',['active','soldout']).order('slug').range(offset,offset+499);if(error)throw error;return data;
 },
 async journal(mode,offset,slug){
  const columns='id,slug,title,excerpt,topic,product_ids,published_at,updated_at,ootd_journal_audio_jobs(state,duration_seconds)';
  const q=anon.from('ootd_journal_articles').select(mode==='sitemap'?'slug':mode==='article'?columns+',body':columns).eq('status','published').lte('published_at',new Date().toISOString());
  const {data,error}=mode==='article'?await q.eq('slug',slug!).limit(1):mode==='sitemap'?await q.order('slug').range(offset,offset+499):await q.order('published_at',{ascending:false}).order('id').range(offset,offset+18);
  if(error)throw Error('journal_read');return data as unknown as Awaited<ReturnType<NonNullable<Backend['journal']>>>;
 },
 async journalAudio(slug){
  const a=await admin.from('ootd_journal_articles').select('id,narration_revision').eq('slug',slug).eq('status','published').lte('published_at',new Date().toISOString()).maybeSingle();
  if(a.error)throw Error('journal_read');if(!a.data)return null;
  const j=await admin.from('ootd_journal_audio_jobs').select('storage_path').eq('article_id',a.data.id).eq('article_revision',a.data.narration_revision).eq('state','ready').maybeSingle();
  if(j.error)throw Error('journal_audio_read');if(!j.data||!/^[-a-f0-9]{36}\/[-a-f0-9]{36}\.mp3$/.test(j.data.storage_path??''))return null;
  const signed=await admin.storage.from('ootd-journal-audio').createSignedUrl(j.data.storage_path,900);
  if(signed.error)throw Error('journal_audio_sign');return signed.data.signedUrl;
 },
 async journalProducts(ids){const {data,error}=await anon.from('products').select('id,slug,name,price,status,product_images(id,position)').in('id',ids).in('status',['active','soldout']).limit(ids.length);if(error)throw Error('journal_products');return data;},
 async sign(path,seconds){const {data,error}=await admin.storage.from('fashion-images').createSignedUrl(path,seconds);if(error)return null;return data.signedUrl;}
};
Deno.serve(handler(key,backend));
