import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
const env=(n:string)=>Deno.env.get(n)||'';
const named=(n:string)=>{try{return JSON.parse(env(n)).default||'';}catch{return '';}};
const url=env('SUPABASE_URL'),key=named('SUPABASE_PUBLISHABLE_KEYS')||env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY'),secret=named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY');
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const db=createClient(url,secret,opts);
const APP='1142690281880683',PAGE='1468378443028346',IG='17841453819874948',GRAPH='https://graph.facebook.com/v27.0/';
const origins=new Set(['https://studio.ootd.web.id','http://127.0.0.1:4173']);
const platforms=['facebook_feed','facebook_reels','instagram_feed','instagram_reels'];
const publicConnection='state,page_name,instagram_username,expires_at,data_expires_at,checked_at';
type Credentials={token:string;appSecret:string};
type Connection={state:string;page_name:string|null;instagram_username:string|null;expires_at:string|null;data_expires_at:string|null;checked_at:string};
class InvalidToken extends Error{}
async function graph(path:string,token:string,params:Record<string,string>){
 const u=new URL(path,GRAPH);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
 const r=await fetch(u,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000),redirect:'error'});
 if(!r.ok){if(r.status===400||r.status===401||r.status===403)throw new InvalidToken('Token atau izin Meta tidak valid.');throw Error('Meta sementara tidak tersedia.');}
 return await r.json();
}
const date=(n:unknown)=>typeof n==='number'&&n>0&&Number.isFinite(n)?new Date(n*1000).toISOString():null;
async function validate(c:Credentials):Promise<Connection>{
 const debug=await graph('debug_token',APP+'|'+c.appSecret,{input_token:c.token});
 const d=debug.data;
 if(!d?.is_valid||d.app_id!==APP||d.type!=='PAGE'||(d.profile_id&&d.profile_id!==PAGE))throw new InvalidToken('Gunakan Page Access Token OOTD dari aplikasi yang benar.');
 if(!['pages_manage_posts','pages_read_engagement','instagram_basic','instagram_content_publish'].every(s=>Array.isArray(d.scopes)&&d.scopes.includes(s)))throw new InvalidToken('Izin publikasi Facebook atau Instagram belum lengkap.');
 const p=await graph('me',c.token,{fields:'id,name,instagram_business_account{id,username}'});
 if(p.id!==PAGE||p.instagram_business_account?.id!==IG)throw new InvalidToken('Token tidak sesuai dengan Facebook dan Instagram OOTD.');
 return {state:'valid',page_name:String(p.name||'OOTD').slice(0,100),instagram_username:String(p.instagram_business_account.username||'ootd.web.id').slice(0,100),expires_at:date(d.expires_at),data_expires_at:date(d.data_access_expires_at),checked_at:new Date().toISOString()};
}
async function event(name:string){const r=await db.from('ootd_social_events').insert({event:name});if(r.error)throw Error('Riwayat tidak dapat disimpan.');}
async function snapshot(){
 const [c,s,q,e]=await Promise.all([db.from('ootd_social_connection').select(publicConnection).eq('id',true).single(),db.from('ootd_social_settings').select('enabled,platforms,days,times,caption_mode').eq('id',true).single(),db.from('ootd_social_queue').select('id,platform,slot,product_name,caption,affiliate_url,state').order('slot',{ascending:false}).limit(40),db.from('ootd_social_events').select('id,event,created_at').order('created_at',{ascending:false}).limit(20)]);
 if([c,s,q,e].some(x=>x.error))throw Error('Data automasi gagal dimuat.');
 return {connection:c.data,settings:s.data,queue:q.data,events:e.data};
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'',headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 if(origins.has(origin)){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Methods']='POST, OPTIONS';headers['Access-Control-Allow-Headers']='authorization, apikey, content-type, x-client-info';}
 const respond=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&!origins.has(origin))return respond(403,{error:'Origin tidak diizinkan.'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return respond(405,{error:'Metode tidak diizinkan.'});
 try{
  const token=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];if(!token)return respond(401,{error:'Sesi tidak sah.'});
  const client=createClient(url,key,{...opts,global:{headers:{Authorization:'Bearer '+token}}});
  const user=await client.auth.getUser(token);if(user.error||!user.data.user)return respond(401,{error:'Sesi tidak sah.'});
  const owner=await client.rpc('ootd_team_owner');if(owner.error||owner.data!==true)return respond(403,{error:'Hanya Owner dengan authenticator aktif yang dapat mengelola automasi.'});
  const raw=await req.text();if(raw.length>22000)return respond(400,{error:'Permintaan terlalu besar.'});
  let b;try{b=JSON.parse(raw);}catch{return respond(400,{error:'Permintaan tidak valid.'});}
  if(!b||typeof b!=='object')return respond(400,{error:'Permintaan tidak valid.'});
  if(b.action==='status')return respond(200,await snapshot());
  if(b.action==='connect'){
   const c={token:typeof b.token==='string'?b.token.trim():'',appSecret:typeof b.appSecret==='string'?b.appSecret.trim():''};
   if(!/^[A-Za-z0-9_-]{30,10000}$/.test(c.token)||! /^[a-f0-9]{32}$/i.test(c.appSecret))return respond(400,{error:'Periksa Page Access Token dan App Secret.'});
   const verified=await validate(c);
   const store=await db.rpc('ootd_social_store_secret',{value:JSON.stringify(c)});if(store.error)throw Error('Penyimpanan kredensial gagal.');
   const update=await db.from('ootd_social_connection').update(verified).eq('id',true);if(update.error)throw Error('Status koneksi gagal disimpan.');
   await event('token_saved');return respond(200,await snapshot());
  }
  if(b.action==='check'){
   const saved=await db.rpc('ootd_social_read_secret');if(saved.error||!saved.data)return respond(400,{error:'Belum ada token tersimpan.'});
   let verified:Connection;
   try{verified=await validate(JSON.parse(saved.data));}catch(e){verified={state:e instanceof InvalidToken?'invalid':'unknown',page_name:null,instagram_username:null,expires_at:null,data_expires_at:null,checked_at:new Date().toISOString()};}
   const update=await db.from('ootd_social_connection').update(verified).eq('id',true);if(update.error)throw Error('Status gagal disimpan.');
   await event('token_checked');return respond(200,await snapshot());
  }
  if(b.action==='disconnect'){
   const r=await db.rpc('ootd_social_store_secret',{value:null});if(r.error)throw Error('Koneksi gagal diputus.');
   await event('disconnected');return respond(200,await snapshot());
  }
  if(b.action==='save'){
   const s=b.settings;
   const unique=(a:unknown)=>Array.isArray(a)&&new Set(a).size===a.length;
   if(!s||typeof s.enabled!=='boolean'||!unique(s.platforms)||s.platforms.length<1||s.platforms.length>4||!s.platforms.every((v:unknown)=>platforms.includes(String(v)))||!unique(s.days)||s.days.length<1||s.days.length>7||!s.days.every((v:unknown)=>Number.isInteger(v)&&Number(v)>=1&&Number(v)<=7)||!unique(s.times)||s.times.length<1||s.times.length>5||!s.times.every((v:unknown)=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))||!['stored','catalog'].includes(s.caption_mode))return respond(400,{error:'Periksa platform, hari dan jam jadwal.'});
   const r=await db.from('ootd_social_settings').update({enabled:s.enabled,platforms:s.platforms,days:s.days,times:s.times,caption_mode:s.caption_mode,updated_at:new Date().toISOString()}).eq('id',true);if(r.error)throw Error('Jadwal gagal disimpan.');
   await event('schedule_saved');return respond(200,await snapshot());
  }
  if(b.action==='skip'){
   if(typeof b.id!=='string'||!/^[a-f0-9-]{36}$/i.test(b.id))return respond(400,{error:'Draf tidak valid.'});
   const r=await db.from('ootd_social_queue').update({state:'skipped'}).eq('id',b.id).eq('state','draft').select('id').maybeSingle();if(r.error||!r.data)return respond(409,{error:'Draf sudah berubah.'});
   await event('draft_skipped');return respond(200,await snapshot());
  }
  return respond(400,{error:'Tindakan tidak dikenal.'});
 }catch(e){return respond(e instanceof InvalidToken?400:503,{error:e instanceof InvalidToken?e.message:'Automasi belum dapat diproses. Coba lagi.'});}
});
