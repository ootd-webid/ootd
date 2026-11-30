import {createClient} from '@supabase/supabase-js';
import {isAdmin,loginSchema} from '../lib/auth-policy';
export const owner='ootd.web.id@gmail.com';
export const localOrigin='http://127.0.0.1:4173';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL||'',key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'';
export const studioOrigin='https://studio.ootd.web.id';
export const onlineMode=process.env.NEXT_PUBLIC_OOTD_ADMIN_ONLINE==='1';
export function allowedAdminOrigin(origin:string,online=onlineMode){return online?origin===studioOrigin||origin==='https://ootd.web.id'||origin==='https://ootd.ootd-web-id.workers.dev':origin===localOrigin;}
export const sb=typeof window!=='undefined'&&allowedAdminOrigin(location.origin)&&url&&key?createClient(url,key,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}}):null;
export function adminStage(user:{email?:string;app_metadata?:Record<string,unknown>}|null|undefined,aal:string|null|undefined){
 return !isAdmin(user)?'login':aal==='aal2'?'ready':'mfa';
}
export async function checkAdmin(){
 if(!sb)return 'login';
 const u=await sb.auth.getUser();
 if(u.error||!isAdmin(u.data.user))return 'login';
 const a=await sb.auth.mfa.getAuthenticatorAssuranceLevel();
 if(a.error)throw Error('Verifikasi keamanan gagal.');
 if(a.data.currentLevel==='aal2')return 'ready';
 const preference=await sb.rpc('ootd_totp_required');
 return !preference.error&&preference.data===false?'ready':'mfa';
}
export async function signIn(email:string,password:string){
 if(!sb)throw Error('Panel belum dikonfigurasi atau origin tidak sah.');
 const p=loginSchema.safeParse({email,password});
 if(!p.success)throw Error('Email atau kata sandi salah.');
 const r=await sb.auth.signInWithPassword(p.data);
 if(r.error||!isAdmin(r.data.user)){
  if(r.data.session)await sb.auth.signOut({scope:'local'});
  throw Error(r.error?.status===429?'Terlalu banyak percobaan. Coba lagi nanti.':'Email atau kata sandi salah.');
 }
 return checkAdmin();
}
export async function requireAdmin(){
 if(!sb||await checkAdmin()!=='ready')throw Error('Sesi administrator dengan MFA diperlukan.');
 return sb;
}
