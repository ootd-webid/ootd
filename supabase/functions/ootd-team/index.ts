import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {isRemoved,isManagedContributor,canRestore,canResend,isListed,invitationLink,canManuallyActivate,validInitialPassword} from './member-lifecycle.ts';
const env=(n:string)=>Deno.env.get(n)||'';
const named=(n:string)=>{try{return JSON.parse(env(n)).default||'';}catch{return '';}};
const url=env('SUPABASE_URL'),key=named('SUPABASE_PUBLISHABLE_KEYS')||env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY'),secret=named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY');
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const service=createClient(url,secret,opts);
const ownerEmail='ootd.web.id@gmail.com';
const allowed=new Set(['https://studio.ootd.web.id','http://127.0.0.1:4173']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function allUsers(){
 const result=[];for(let page=1;page<=20;page++){const r=await service.auth.admin.listUsers({page,perPage:200});if(r.error)throw Error('Daftar akun gagal dimuat.');result.push(...r.data.users);if(r.data.users.length<200)return result;}
 throw Error('Daftar akun melebihi batas. Hubungi pengelola.');
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'',headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 if(allowed.has(origin)){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Methods']='POST, OPTIONS';headers['Access-Control-Allow-Headers']='authorization, apikey, content-type, x-client-info';}
 const json=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&!allowed.has(origin))return json(403,{error:'Origin tidak diizinkan.'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return json(405,{error:'Metode tidak diizinkan.'});
 try{
 const token=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];if(!token)return json(401,{error:'Sesi tidak sah.'});
 const client=createClient(url,key,{...opts,global:{headers:{Authorization:'Bearer '+token}}});
 const {data,error}=await client.auth.getUser(token);
 if(error||!data.user||data.user.email?.toLowerCase()!==ownerEmail)return json(403,{error:'Akses Owner diperlukan.'});
 const check=await client.rpc('ootd_team_owner');if(check.error||check.data!==true)return json(403,{error:'Akses Owner atau sesi keamanan tidak sah. Masuk kembali.'});
 const raw=await req.text();if(raw.length>4096)return json(400,{error:'Permintaan terlalu besar.'});
 const body=JSON.parse(raw);if(!body||typeof body!=='object')return json(400,{error:'Permintaan tidak valid.'});
 if(body.action==='list'){
 const users=await allUsers();return json(200,{members:users.filter(isListed).map(u=>({id:u.id,email:u.email,name:typeof u.user_metadata?.display_name==='string'?u.user_metadata.display_name.slice(0,100):u.email?.split('@')[0],owner:u.id===data.user.id,active:u.app_metadata?.role==='admin',confirmed:!!u.email_confirmed_at,manualActivation:canManuallyActivate(u,data.user.id,ownerEmail)}))});
 }
 if(body.action==='invite'){
 const email=typeof body.email==='string'?body.email.trim().toLowerCase():'',name=typeof body.name==='string'?body.name.trim():'';
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!name||name.length>100||email===ownerEmail)return json(400,{error:'Nama atau email tidak valid.'});
 const existing=(await allUsers()).find(u=>u.email?.toLowerCase()===email);
 if(existing){
  if(!canRestore(existing,data.user.id,ownerEmail))return json(409,{error:'Email sudah terdaftar. Gunakan akun yang ada.'});
  // Recheck the exact account; never promote an unrelated Auth user.
  const current=await service.auth.admin.getUserById(existing.id);const u=current.data?.user;
  if(current.error||!u||u.email?.toLowerCase()!==email||!canRestore(u,data.user.id,ownerEmail))return json(409,{error:'Status akun berubah. Muat ulang daftar.'});
  const revoked=await service.rpc('ootd_revoke_member_sessions',{target:u.id});if(revoked.error)return json(500,{error:'Sesi lama belum dicabut.'});
  let activation:string|undefined;
  if(!u.email_confirmed_at){
   const link=await service.auth.admin.generateLink({type:'invite',email});
   if(link.error||link.data.user?.id!==u.id||!link.data.properties?.hashed_token)return json(409,{error:'Undangan baru belum dapat dibuat. Akun tetap dihapus dari tim.'});
   activation=invitationLink(link.data.properties.hashed_token);
  }
  const updated=await service.auth.admin.updateUserById(u.id,{app_metadata:{role:'admin',team_removed:false},user_metadata:{display_name:name},ban_duration:'none'});
  if(updated.error)return json(500,{error:'Akun belum dapat dipulihkan.'});
  return json(200,{ok:true,restored:true,activation});
 }
 const created=await service.auth.admin.generateLink({type:'invite',email,options:{data:{display_name:name}}});
 if(created.error||!created.data.user||!created.data.properties?.hashed_token)return json(400,{error:'Undangan gagal dibuat.'});
 if(created.data.user.id===data.user.id||created.data.user.email?.toLowerCase()!==email||created.data.user.email_confirmed_at||created.data.user.app_metadata?.role)return json(409,{error:'Status akun berubah. Muat ulang daftar.'});
 const promoted=await service.auth.admin.updateUserById(created.data.user.id,{app_metadata:{role:'admin',team_removed:false}});
 if(promoted.error)return json(500,{error:'Akun undangan belum memiliki akses. Periksa Authentication sebelum mengundang ulang.'});
 return json(200,{activation:invitationLink(created.data.properties.hashed_token)});
 }
 if(['disable','enable','remove','resend','manual_activate'].includes(body.action)){
 const id=typeof body.id==='string'?body.id:'';if(!uuid.test(id)||id===data.user.id)return json(400,{error:'Akun Owner dilindungi.'});
 const target=await service.auth.admin.getUserById(id);const u=target.data?.user;
 if(target.error||!u||!isManagedContributor(u,data.user.id,ownerEmail)||isRemoved(u))return json(404,{error:'Kontributor tidak ditemukan.'});
 if(body.action==='manual_activate'){
  // Owner and current session already verified above. No role promotion,
  // unban, password reset of confirmed accounts or direct Auth-table writes.
  if(!canManuallyActivate(u,data.user.id,ownerEmail))return json(409,{error:'Aktivasi manual hanya untuk kontributor aktif yang belum pernah masuk dan belum dikonfirmasi.'});
  if(body.confirmEmail!==true||typeof body.email!=='string'||body.email.trim().toLowerCase()!==u.email?.toLowerCase())return json(400,{error:'Owner harus memastikan alamat email kontributor sebelum mengaktifkan.'});
  if(!validInitialPassword(body.password))return json(400,{error:'Kata sandi minimal 8 karakter, maksimal 72 byte, tanpa karakter kontrol.'});
  const revoked=await service.rpc('ootd_revoke_member_sessions',{target:id});
  if(revoked.error)return json(500,{error:'Sesi lama belum dicabut. Aktivasi dibatalkan.'});
  const current=await service.auth.admin.getUserById(id);const member=current.data?.user;
  if(current.error||!member||member.email?.toLowerCase()!==u.email?.toLowerCase()||!canManuallyActivate(member,data.user.id,ownerEmail))return json(409,{error:'Status akun berubah. Muat ulang daftar.'});
  const updated=await service.auth.admin.updateUserById(id,{password:body.password,email_confirm:true});
  if(updated.error)return json(400,{error:'Aktivasi gagal. Periksa persyaratan kata sandi atau coba lagi.'});
  if(updated.data.user?.id!==id||!updated.data.user.email_confirmed_at)return json(500,{error:'Aktivasi belum terkonfirmasi. Muat ulang daftar.'});
  return json(200,{ok:true});
 }
 if(body.action==='resend'){
  if(!canResend(u,data.user.id,ownerEmail)||!u.email)return json(409,{error:'Undangan ulang hanya tersedia untuk akun aktif yang belum mengonfirmasi email.'});
  const link=await service.auth.admin.generateLink({type:'invite',email:u.email});
  if(link.error||link.data.user?.id!==id||!link.data.properties?.hashed_token)return json(409,{error:'Undangan baru belum dapat dibuat. Muat ulang status akun.'});
  return json(200,{activation:invitationLink(link.data.properties.hashed_token)});
 }
 if(body.action==='enable'){
  if(u.app_metadata?.role!=='disabled_admin')return json(409,{error:'Akun sudah aktif.'});
  const revoked=await service.rpc('ootd_revoke_member_sessions',{target:id});if(revoked.error)return json(500,{error:'Sesi lama belum dicabut.'});
  let activation:string|undefined;
  if(!u.email_confirmed_at){
   const link=await service.auth.admin.generateLink({type:'invite',email:u.email!});
   if(link.error||link.data.user?.id!==id||!link.data.properties?.hashed_token)return json(409,{error:'Undangan baru belum dapat dibuat. Akun tetap nonaktif.'});
   activation=invitationLink(link.data.properties.hashed_token);
  }
  const updated=await service.auth.admin.updateUserById(id,{app_metadata:{role:'admin',team_removed:false},ban_duration:'none'});if(updated.error)return json(500,{error:'Aktivasi gagal.'});
  return json(200,{ok:true,activation});
 }
 // Remove membership, not Auth identity or catalog history. The disabled role
 // and ban block current and future access even if session revocation fails.
 const remove=body.action==='remove';
 const updated=await service.auth.admin.updateUserById(id,{app_metadata:{role:'disabled_admin',team_removed:remove},ban_duration:'876000h'});
 if(updated.error)return json(500,{error:remove?'Penghapusan dari tim gagal.':'Penonaktifan gagal.'});
 const revoked=await service.rpc('ootd_revoke_member_sessions',{target:id});
 if(revoked.error)return json(500,{error:'Akses telah diblokir, tetapi pencabutan sesi perlu diperiksa.'});
 return json(200,{ok:true});
 }
 return json(400,{error:'Tindakan tidak dikenal.'});
 }catch{return json(500,{error:'Pengelolaan tim gagal. Coba kembali.'});}
});
