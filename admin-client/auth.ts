import {createClient} from '@supabase/supabase-js';
import {isAdmin,loginSchema} from '../lib/auth-policy';
export const owner='ootd.web.id@gmail.com';
export const localOrigin='http://127.0.0.1:4173';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL||'',key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'';
export const studioOrigin='https://studio.ootd.web.id';
export const onlineMode=process.env.NEXT_PUBLIC_OOTD_ADMIN_ONLINE==='1';
export function allowedAdminOrigin(origin:string,online=onlineMode){return online?origin===studioOrigin:origin===localOrigin;}
export const adminStorageKey='ootd-studio-auth-v1';
// Default remains tab-scoped. Persist only after explicit trusted-device consent.
const volatileStorage=new Map<string,string>();
const read=(kind:'sessionStorage'|'localStorage',k:string)=>{try{return window[kind].getItem(k);}catch{return null;}};
const remove=(kind:'sessionStorage'|'localStorage',k:string)=>{try{window[kind].removeItem(k);}catch{}};
let remember=typeof window!=='undefined'&&onlineMode&&allowedAdminOrigin(location.origin)&&!read('sessionStorage',adminStorageKey)&&!!read('localStorage',adminStorageKey);
const adminStorage={
 getItem(k:string){return volatileStorage.get(k)??(remember?read('localStorage',k):read('sessionStorage',k))??null;},
 setItem(k:string,v:string){
  const primary=remember?'localStorage':'sessionStorage';
  try{window[primary].setItem(k,v);volatileStorage.delete(k);if(remember)remove('sessionStorage',k);}
  catch{
   if(remember){remember=false;remove('localStorage',k);try{window.sessionStorage.setItem(k,v);volatileStorage.delete(k);return;}catch{}}
   volatileStorage.set(k,v);
  }
 },
 removeItem(k:string){volatileStorage.delete(k);remove(remember?'localStorage':'sessionStorage',k);}
};
export function clearAdminStorage(){for(const suffix of ['', '-code-verifier','-user']){const k=adminStorageKey+suffix;volatileStorage.delete(k);remove('sessionStorage',k);remove('localStorage',k);}remember=false;}
export const sb=typeof window!=='undefined'&&allowedAdminOrigin(location.origin)&&url&&key?createClient(url,key,{auth:{storage:adminStorage,storageKey:adminStorageKey,persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}}):null;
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
type AdminStage='login'|'ready'|'mfa';
let verifying:Promise<AdminStage>|null=null;
export function checkAdmin():Promise<AdminStage>{
 if(!verifying)verifying=verifyAdmin().finally(()=>{verifying=null;});
 return verifying;
}
async function verifyAdmin():Promise<AdminStage>{
 if(!sb)return 'login';
 const session=await sb.auth.getSession();
 if(session.error){
  if(session.error.name==='AuthSessionMissingError')return 'login';
  if(['refresh_token_not_found','refresh_token_already_used','session_not_found','session_expired','user_banned'].includes(session.error.code??''))return 'login';
  throw Error('Koneksi sesi terganggu. Coba lagi.');
 }
 if(!session.data.session)return 'login';
 // Stored session alone is not authorization: validate the account with Auth.
 let u=await sb.auth.getUser();
 if(u.error){
  if(u.error.name==='AuthSessionMissingError'||['session_not_found','session_expired','user_banned','user_not_found'].includes(u.error.code??''))return 'login';
  if([401,403].includes(u.error.status??0)){
   // A JWT may expire during this request. Ask the SDK to rotate the token once,
   // then validate again; never treat a transient network failure as revocation.
   const refreshed=await sb.auth.refreshSession();
   if(refreshed.error){if(['refresh_token_not_found','refresh_token_already_used','session_not_found','session_expired','user_banned'].includes(refreshed.error.code??'')||refreshed.error.name==='AuthSessionMissingError')return 'login';throw Error('Koneksi pembaruan sesi terganggu. Coba lagi.');}
   if(!refreshed.data.session)return 'login';
   const checked=await sb.auth.getUser();
   if(checked.error){if([401,403].includes(checked.error.status??0)&&checked.error.name!=='AuthRetryableFetchError')return 'login';throw Error('Koneksi verifikasi akun terganggu. Coba lagi.');}
   u=checked;
  }else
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
export async function signIn(email:string,password:string,rememberDevice=false){
 if(!sb)throw Error('Panel belum dikonfigurasi atau origin tidak sah.');
 const p=loginSchema.safeParse({email,password});
 if(!p.success)throw Error('Email atau kata sandi salah.');
 remember=onlineMode&&rememberDevice;
 const r=await sb.auth.signInWithPassword(p.data);
 if(r.error||!isAdmin(r.data.user)){
  if(r.data.session)await sb.auth.signOut({scope:'local'});
  throw Error(r.error?.status===429?'Terlalu banyak percobaan. Coba lagi nanti.':'Email atau kata sandi salah.');
 }
 // The UI restores via the full server-side verification flow before mounting the dashboard.
}
export async function requireAdmin(){
 if(!sb||await checkAdmin()!=='ready')throw Error('Sesi administrator yang sah diperlukan.');
 return sb;
}
