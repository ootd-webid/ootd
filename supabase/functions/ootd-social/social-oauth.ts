import type {SupabaseClient} from 'npm:@supabase/supabase-js@2.89.0';
import {newOAuthState,hashOAuthState,threadsAuthorizeUrl,exchangeThreadsCode,verifiedSessionHash,THREADS_OAUTH_REDIRECT} from './threads-oauth.ts';
import {THREADS_APP} from './threads-adapter.ts';
import {META_APP,metaAuthorizeUrl,metaTokenRequest,exchangeMetaCode} from './meta-oauth.ts';
import {validateThreadsOAuth,threadsOAuthTransport} from './threads.ts';
type Provider='meta'|'threads';
type Credentials={token:string;appSecret:string};
type MetaValidator=(c:Credentials)=>Promise<{verified:unknown;credentials:Credentials}>;
const ready=(p:Provider)=>Deno.env.get(p==='meta'?'OOTD_META_OAUTH_READY':'OOTD_THREADS_OAUTH_READY')==='true';
const provider=(v:unknown):Provider=>{if(v!=='meta'&&v!=='threads')throw Error('oauth_input_invalid');return v;};
const secretValid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{32}$/i.test(v);
async function config(db:SupabaseClient,p:Provider){const r=await db.rpc('ootd_oauth_config_read',{p_provider:p});if(r.error||!r.data||!Number.isSafeInteger(r.data.revision))throw Error('oauth_config_unavailable');return r.data as {revision:number;login_config_id:string|null;verified_at:string|null;app_secret:string|null};}
export async function oauthPublicConfig(db:SupabaseClient,p:Provider){
 const r=await db.from('ootd_social_oauth_config').select('revision,login_config_id,verified_at,secret_id').eq('provider',p).single();
 if(r.error||!r.data)return {app_id:p==='meta'?META_APP:THREADS_APP,redirect_uri:THREADS_OAUTH_REDIRECT,configured:false,revision:0,login_config_id:null,verified_at:null,ready:false};
 const c=r.data;
 return {app_id:p==='meta'?META_APP:THREADS_APP,redirect_uri:THREADS_OAUTH_REDIRECT,configured:!!c.secret_id,revision:c.revision,login_config_id:c.login_config_id,verified_at:c.verified_at,ready:ready(p)&&!!c.secret_id};
}
async function verifyApp(p:Provider,secret:string){
 const result=p==='meta'?await metaTokenRequest({client_id:META_APP,client_secret:secret,grant_type:'client_credentials'}):await threadsOAuthTransport('oauth/access_token',{client_id:THREADS_APP,client_secret:secret,grant_type:'client_credentials'});
 if(typeof result?.access_token!=='string'||!result.access_token)throw Error('oauth_app_not_configured');
}
export async function socialOAuthAction(db:SupabaseClient,b:any,owner:string,token:string,validateMeta:MetaValidator){
 const session=await verifiedSessionHash(token,owner);
 if(b.action==='social_oauth_config_save'){
  const p=provider(b.provider),c=await config(db,p);
  if(!Number.isSafeInteger(b.revision)||b.revision!==c.revision||typeof b.appSecret!=='string'||b.appSecret.length>32)throw Error('oauth_config_changed');
  let appSecret=b.appSecret||c.app_secret;
  // Reuse the current app secret entirely on the server, even with an expired access token.
  if(!appSecret){const saved=await db.rpc(p==='meta'?'ootd_social_read_secret':'ootd_threads_secret');if(!saved.error&&saved.data?.value){try{appSecret=JSON.parse(saved.data.value).appSecret;}catch{/* reject below */}}}
  if(!secretValid(appSecret))throw Error('oauth_app_not_configured');
  const login=p==='meta'?(b.loginConfigId||null):null;
  if(login!==null&&(typeof login!=='string'||!/^[0-9]{1,100}$/.test(login)))throw Error('oauth_input_invalid');
  await verifyApp(p,appSecret);
  const saved=await db.rpc('ootd_oauth_config_save',{p_provider:p,p_secret:appSecret,p_login_config_id:login,p_expected:c.revision});
  if(saved.error||saved.data!==true)throw Error('oauth_config_changed');
  return {config:await oauthPublicConfig(db,p)};
 }
 if(b.action==='social_oauth_start'){
  const p=provider(b.provider),c=await config(db,p);
  if(!ready(p))throw Error('oauth_not_ready');
  if(!secretValid(c.app_secret))throw Error('oauth_app_not_configured');
  const state=newOAuthState(),r=await db.rpc('ootd_oauth_begin',{p_provider:p,p_owner:owner,p_session_hash:session,p_state_hash:await hashOAuthState(state),p_config_revision:c.revision});
  if(r.error||r.data!==true)throw Error('oauth_start_rejected');
  return {authorize_url:p==='meta'?metaAuthorizeUrl(state,c.login_config_id):threadsAuthorizeUrl(state)};
 }
 if(b.action!=='social_oauth_complete'||typeof b.state!=='string'||typeof b.code!=='string')throw Error('oauth_input_invalid');
 const claim=await db.rpc('ootd_oauth_claim',{p_owner:owner,p_session_hash:session,p_state_hash:await hashOAuthState(b.state)});
 if(claim.error||!claim.data||!Number.isSafeInteger(claim.data.revision)||!Number.isSafeInteger(claim.data.config_revision))throw Error('oauth_state_expired_or_used');
 const p=provider(claim.data.provider),c=await config(db,p);
 if(!ready(p)||c.revision!==claim.data.config_revision||!secretValid(c.app_secret))throw Error('oauth_config_changed');
 let credentials:Credentials,metadata:unknown;
 if(p==='meta'){
  const candidate=await exchangeMetaCode(metaTokenRequest,b.code,c.app_secret);
  const result=await validateMeta({token:candidate,appSecret:c.app_secret});
  credentials=result.credentials;metadata=result.verified;
 }else{
  const candidate=await exchangeThreadsCode(threadsOAuthTransport,b.code,c.app_secret);
  credentials={token:candidate.token,appSecret:c.app_secret};
  const verified=await validateThreadsOAuth(credentials);
  const original=await db.from('ootd_threads_connection').select('account_id').eq('id',true).single();
  if(original.error||verified.account_id!==candidate.accountId||original.data.account_id&&original.data.account_id!==verified.account_id)throw Error('threads_account_mismatch');
  metadata=verified;
 }
 const stored=await db.rpc('ootd_oauth_commit',{p_provider:p,p_value:JSON.stringify(credentials),p_metadata:metadata,p_expected:claim.data.revision,p_config_revision:c.revision});
 if(stored.error||stored.data!==true)throw Error('oauth_config_changed');
 return {provider:p,connected:true};
}
