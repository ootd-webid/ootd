// Backend-only OAuth exchange primitives. No live route until callback/session and app configuration are verified.
import {THREADS_APP,validId} from './threads-adapter.ts';
import {commentScopes} from './comment-policy.ts';
export const THREADS_OAUTH_REDIRECT='https://studio.ootd.web.id/integrasi/oauth/callback';
const scopes=[...new Set(['threads_basic','threads_content_publish','threads_manage_insights',...commentScopes.threads.read,...commentScopes.threads.write])];
const hex=(v:Uint8Array)=>Array.from(v,x=>x.toString(16).padStart(2,'0')).join('');
export function newOAuthState(){return hex(crypto.getRandomValues(new Uint8Array(32)));}
export async function hashOAuthState(state:string){
 if(!/^[0-9a-f]{64}$/.test(state))throw Error('oauth_state_invalid');
 return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(state))));
}
export function threadsAuthorizeUrl(state:string){
 if(!/^[0-9a-f]{64}$/.test(state))throw Error('oauth_state_invalid');
 const url=new URL('https://threads.net/oauth/authorize');
 url.search=new URLSearchParams({client_id:THREADS_APP,redirect_uri:THREADS_OAUTH_REDIRECT,scope:scopes.join(','),response_type:'code',state}).toString();
 return url.toString();
}
// Preserve integer IDs exactly as sent by the provider, before rounding by JS.
export function parseThreadsTokenResponse(raw:string){
 return JSON.parse(raw,(key:string,value:unknown,context?:{source?:string})=>{
  if(key!=='user_id'||typeof value!=='number')return value;
  const source=context?.source;
  if(typeof source==='string'&&/^[0-9]{1,100}$/.test(source))return source;
  if(Number.isSafeInteger(value)&&value>=0)return String(value);
  throw Error('oauth_account_invalid');
 });
}
export const PINTEREST_APP='1649427';
export const PINTEREST_OAUTH_REDIRECT='https://studio.ootd.web.id/integrasi/oauth/callback';
export const PINTEREST_SCOPES=['boards:read','boards:write','pins:read','pins:write','user_accounts:read'] as const;
export function pinterestAuthorizeUrl(state:string){
 if(!/^[0-9a-f]{64}$/.test(state))throw Error('oauth_state_invalid');
 const u=new URL('https://www.pinterest.com/oauth/');
 u.search=new URLSearchParams({client_id:PINTEREST_APP,redirect_uri:PINTEREST_OAUTH_REDIRECT,response_type:'code',scope:PINTEREST_SCOPES.join(','),state}).toString();return u.href;
}
type PinterestCall=(url:URL,headers:HeadersInit,body:URLSearchParams)=>Promise<unknown>;
export async function exchangePinterestCode(code:string,secret:string,call:PinterestCall){
 if(typeof code!=='string'||!code||code.length>4096||/[\s\x00-\x1f]/.test(code)||typeof secret!=='string'||secret.length<16||secret.length>256)throw Error('oauth_input_invalid');
 const auth=btoa(PINTEREST_APP+':'+secret);
 const r=record(await call(new URL('https://api.pinterest.com/v5/oauth/token'),{Authorization:'Basic '+auth,'Content-Type':'application/x-www-form-urlencoded'},new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:PINTEREST_OAUTH_REDIRECT})));
 const token=typeof r.access_token==='string'?r.access_token:'',refresh=typeof r.refresh_token==='string'?r.refresh_token:'',expires=Number(r.expires_in);
 const scopes=typeof r.scope==='string'?r.scope.split(/[ ,]+/).filter(Boolean):[];
 if(!token||token.length>10000||!refresh||refresh.length>10000||!Number.isSafeInteger(expires)||expires<60||!PINTEREST_SCOPES.every(s=>scopes.includes(s)))throw Error('pinterest_scopes_missing');
 return {token,refreshToken:refresh,expiresIn:expires,scopes};
}
export async function pinterestProfile(token:string,call:(path:string,token:string)=>Promise<unknown>){
 const raw=record(await call('/user_account',token)),username=typeof raw.username==='string'?raw.username:'',accountType=typeof raw.account_type==='string'?raw.account_type:'';
 if(!/^[A-Za-z0-9_.-]{1,100}$/.test(username))throw Error('pinterest_account_invalid');
 return {username,account_type:accountType,checked_at:new Date().toISOString()};
}
// Stage labels are derived only from fixed internal routes, never from provider strings.
export function threadsOAuthStage(path:string,params:Record<string,string>){
 if(path==='oauth/access_token'&&params.grant_type==='authorization_code')return 'code_exchange';
 if(path==='access_token'&&params.grant_type==='th_exchange_token')return 'long_exchange';
 if(path==='refresh_access_token'&&params.grant_type==='th_refresh_token')return 'refresh';
 if(path==='oauth/access_token'&&params.grant_type==='client_credentials')return 'app_token';
 if(path==='debug_token')return 'debug_token';
 if(path==='me')return 'profile';
 return null;
}
export function threadsOAuthFailure(stage:string,status:number,body:unknown){
 const r=record(record(body).error);
 const n=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=9999999?v:null;
 return {event:'threads_oauth_provider_rejected',stage,http_status:status,provider_code:n(r.code),provider_subcode:n(r.error_subcode)};
}
export function threadsOAuthHttpCode(stage:string,status:number){
 return 'threads_'+stage+'_http_'+status;
}
// Use the explicit access_token query parameter for the documented long-lived exchange.
// Do not change publishing calls or the independent app/debug/profile checks.
export function threadsRequest(path:string,params:Record<string,string>,token:string,method:string){
 const u=new URL(path,'https://graph.threads.net/');
 if(u.origin!=='https://graph.threads.net')throw Error('invalid_threads_path');
 const stage=threadsOAuthStage(path,params);
 const long=stage==='long_exchange'||stage==='refresh';
 if(method==='GET')for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
 if(long){if(method!=='GET'||!token)throw Error('oauth_input_invalid');u.searchParams.set('access_token',token);}
 return {url:u,headers:token&&!long?{Authorization:'Bearer '+token}:{},body:method==='POST'?new URLSearchParams(params):undefined,stage};
}
type OAuthTransport=(path:string,params:Record<string,string>,token:string,method:'GET'|'POST')=>Promise<unknown>;
function record(v:unknown){return v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};}
function accessToken(v:unknown){if(typeof v!=='string'||v.length<20||v.length>10000||!/^[A-Za-z0-9_|-]+$/.test(v))throw Error('oauth_token_invalid');return v;}
export async function exchangeThreadsCode(call:OAuthTransport,code:string,appSecret:string){
 if(typeof code!=='string'||code.length<1||code.length>4096||/[\s\x00-\x1f]/.test(code)||!/^[a-f0-9]{32}$/i.test(appSecret))throw Error('oauth_input_invalid');
 const first=record(await call('oauth/access_token',{client_id:THREADS_APP,client_secret:appSecret,code,grant_type:'authorization_code',redirect_uri:THREADS_OAUTH_REDIRECT},'','POST'));
 const short=accessToken(first.access_token);
 const account=typeof first.user_id==='number'&&Number.isSafeInteger(first.user_id)?String(first.user_id):first.user_id;
 if(!validId(account))throw Error('oauth_account_invalid');
 const long=record(await call('access_token',{grant_type:'th_exchange_token',client_secret:appSecret},short,'GET'));
 return {token:accessToken(long.access_token),accountId:account};
}
// Caller must independently run existing Threads debug/me validation and match accountId,
// then perform the revision-checked Vault write; these primitives do not store credentials.

// Decode only AFTER Auth.getUser(token) and the existing Owner authorization have succeeded.
// Bind to session_id rather than the rotating access token; refresh must not break consent.
export async function verifiedSessionHash(token:string,ownerId:string){
 let claims:Record<string,unknown>;try{const part=token.split('.')[1];if(!part||part.length>16000)throw Error();claims=JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(part.length/4)*4,'=')));}catch{throw Error('oauth_session_invalid');}
 if(claims.sub!==ownerId||typeof claims.session_id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(claims.session_id))throw Error('oauth_session_invalid');
 return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(claims.session_id))));
}
