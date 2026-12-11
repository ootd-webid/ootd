import {createClient} from '@supabase/supabase-js';
import {isAdmin,loginSchema} from '../lib/auth-policy';
export const owner='ootd.web.id@gmail.com';
export const localOrigin='http://127.0.0.1:4173';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL||'',key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'';
export const studioOrigin='https://studio.ootd.web.id';
export const onlineMode=process.env.NEXT_PUBLIC_OOTD_ADMIN_ONLINE==='1';
export function allowedAdminOrigin(origin:string,online=onlineMode){return online?origin===studioOrigin:origin===localOrigin;}
export const adminStorageKey='ootd-studio-auth-v1';
// Tab-scoped storage persists across reloads without keeping credentials in localStorage.
const volatileStorage=new Map<string,string>();
const tabStorage={
 getItem(k:string){try{return window.sessionStorage.getItem(k)??volatileStorage.get(k)??null;}catch{return volatileStorage.get(k)??null;}},
 setItem(k:string,v:string){try{window.sessionStorage.setItem(k,v);volatileStorage.delete(k);}catch{volatileStorage.set(k,v);}},
 removeItem(k:string){volatileStorage.delete(k);try{window.sessionStorage.removeItem(k);}catch{}}
};
export function clearAdminStorage(){for(const suffix of ['', '-code-verifier','-user'])tabStorage.removeItem(adminStorageKey+suffix);}
export const sb=typeof window!=='undefined'&&allowedAdminOrigin(location.origin)&&url&&key?createClient(url,key,{auth:{storage:tabStorage,storageKey:adminStorageKey,persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}}):null;
// Separate anonymous client: never inherits a Studio session or privileged token.
export const publicStudio=typeof window!=='undefined'&&onlineMode&&allowedAdminOrigin(location.origin)&&url&&key?createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'ootd-studio-public-review'}}):null;
export async function publicReviewAccess():Promise<'public'|'closed'|'unknown'>{
 if(!publicStudio)return 'closed';
 try{
  const r=await publicStudio.rpc('ootd_studio_login_required');
  return r.error||typeof r.data!=='boolean'?'unknown':r.data?'closed':'public';
 }catch{return 'unknown';}
}
export async function publicReviewAllowed(){return await publicReviewAccess()==='public';}
export function adminStage(user:{email?:string;app_metadata?:Record<string,unknown>}|null|undefined,aal:string|null|undefined){
 return !isAdmin(user)?'login':aal==='aal2'?'ready':'mfa';
}
export async function checkAdmin(){
 if(!sb)return 'login';
 const session=await sb.auth.getSession();
 if(session.error){
  if(session.error.name==='AuthSessionMissingError'||[400,401,403].includes(session.error.status??0))return 'login';
  throw Error('Koneksi sesi terganggu. Coba lagi.');
 }
 if(!session.data.session)return 'login';
 // Stored session alone is not authorization: validate the account with Auth.
 const u=await sb.auth.getUser();
 if(u.error){
  if(u.error.name==='AuthSessionMissingError'||[401,403].includes(u.error.status??0))return 'login';
  throw Error('Koneksi verifikasi akun terganggu. Coba lagi.');
 }
 if(!isAdmin(u.data.user)){await sb.auth.signOut({scope:'local'});clearAdminStorage();return 'login';}
 const membership=await sb.rpc('ootd_studio_access');
 if(membership.error)throw Error('Akses Studio belum dapat diverifikasi.');
 if(membership.data!==true){await sb.auth.signOut({scope:'local'});clearAdminStorage();return 'login';}
 const preference=await sb.rpc('ootd_totp_required');
 if(preference.error||typeof preference.data!=='boolean')throw Error('Pengaturan keamanan belum dapat diverifikasi. Coba lagi.');
 if(!preference.data)return 'ready';
 const a=await sb.auth.mfa.getAuthenticatorAssuranceLevel();
 if(a.error)throw Error('Verifikasi keamanan gagal.');
 return a.data.currentLevel==='aal2'?'ready':'mfa';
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
 if(!sb||await checkAdmin()!=='ready')throw Error('Sesi administrator yang sah diperlukan.');
 return sb;
}
