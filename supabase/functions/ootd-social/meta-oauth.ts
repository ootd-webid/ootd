// Fixed Facebook Login authorization-code path; no arbitrary URLs or account IDs.
import {THREADS_OAUTH_REDIRECT} from './threads-oauth.ts';
import {commentScopes} from './comment-policy.ts';
export const META_APP='1142690281880683';
export const META_GRAPH='https://graph.facebook.com/v27.0/';
export const META_SCOPES=[...new Set(['pages_show_list','pages_read_engagement','pages_manage_posts','instagram_basic','instagram_content_publish',...commentScopes.facebook.read,...commentScopes.facebook.write,...commentScopes.instagram.read,...commentScopes.instagram.write])];
export function metaAuthorizeUrl(state:string,configId:string|null){
 if(!/^[a-f0-9]{64}$/.test(state)||configId!==null&&!/^[0-9]{1,100}$/.test(configId))throw Error('oauth_input_invalid');
 const url=new URL('https://www.facebook.com/v27.0/dialog/oauth');
 const params=new URLSearchParams({client_id:META_APP,redirect_uri:THREADS_OAUTH_REDIRECT,response_type:'code',state});
 if(configId){params.set('config_id',configId);params.set('override_default_response_type','true');}
 else params.set('scope',META_SCOPES.join(','));
 url.search=params.toString();return url.href;
}
type Exchange=(params:Record<string,string>)=>Promise<unknown>;
function token(data:unknown){const t=(data as {access_token?:unknown}|null)?.access_token;if(typeof t!=='string'||!/^[A-Za-z0-9_|-]{20,10000}$/.test(t))throw Error('oauth_token_invalid');return t;}
export async function exchangeMetaCode(call:Exchange,code:string,secret:string){
 if(!code||code.length>4096||/[\s\x00-\x1f]/.test(code)||!/^[a-f0-9]{32}$/i.test(secret))throw Error('oauth_input_invalid');
 const credentials={client_id:META_APP,client_secret:secret};
 const short=token(await call({...credentials,code,redirect_uri:THREADS_OAUTH_REDIRECT}));
 return token(await call({...credentials,grant_type:'fb_exchange_token',fb_exchange_token:short}));
}
export async function metaTokenRequest(params:Record<string,string>){
 const url=new URL('oauth/access_token',META_GRAPH);url.search=new URLSearchParams(params).toString();
 let r:Response;try{r=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:'error'});}catch{throw Error('oauth_network_error');}
 if(!r.ok)throw Error('oauth_provider_rejected');
 try{return await r.json();}catch{throw Error('oauth_response_invalid');}
}
