// Backend-only OAuth exchange primitives. No live route until callback/session and app configuration are verified.
import {THREADS_APP,validId} from './threads-adapter.ts';
export const THREADS_OAUTH_REDIRECT='https://studio.ootd.web.id/integrasi/oauth/callback';
const scopes=['threads_basic','threads_content_publish','threads_manage_insights'];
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
