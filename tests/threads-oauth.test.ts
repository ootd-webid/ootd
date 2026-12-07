import test from 'node:test';import assert from 'node:assert/strict';
import {newOAuthState,hashOAuthState,threadsAuthorizeUrl,exchangeThreadsCode,THREADS_OAUTH_REDIRECT} from '../supabase/functions/ootd-social/threads-oauth';
import {THREADS_APP} from '../supabase/functions/ootd-social/threads-adapter';
test('state is 256-bit random, hashed and authorization URL is fixed',async()=>{
 const state=newOAuthState();assert.match(state,/^[a-f0-9]{64}$/);assert.notEqual(state,newOAuthState());assert.notEqual(await hashOAuthState(state),state);
 const u=new URL(threadsAuthorizeUrl(state));assert.equal(u.origin,'https://threads.net');assert.equal(u.pathname,'/oauth/authorize');assert.equal(u.searchParams.get('client_id'),THREADS_APP);assert.equal(u.searchParams.get('redirect_uri'),THREADS_OAUTH_REDIRECT);assert.equal(u.searchParams.get('state'),state);assert.equal(u.searchParams.get('response_type'),'code');assert.ok(u.searchParams.get('scope')?.includes('threads_manage_insights'));assert.throws(()=>threadsAuthorizeUrl('untrusted'));await assert.rejects(hashOAuthState('untrusted'));
});
test('exchange uses fixed endpoints and long-lived result, never returns app secret',async()=>{
 const requests:{path:string;params:Record<string,string>;token:string;method:string}[]=[];
 const short='S'.repeat(40),long='L'.repeat(40),secret='a'.repeat(32);
 const result=await exchangeThreadsCode(async(path,params,token,method)=>{requests.push({path,params,token,method});return path==='oauth/access_token'?{access_token:short,user_id:'123'}:{access_token:long};},'authorization-code',secret);
 assert.deepEqual(result,{token:long,accountId:'123'});assert.equal(requests[0].method,'POST');assert.equal(requests[0].params.redirect_uri,THREADS_OAUTH_REDIRECT);assert.equal(requests[1].method,'GET');assert.equal(requests[1].params.grant_type,'th_exchange_token');assert.equal(requests[1].token,short);assert.equal(requests.length,2);
});
test('invalid exchange response stops before requesting long-lived token',async()=>{
 let calls=0;await assert.rejects(exchangeThreadsCode(async()=>{calls++;return {access_token:'bad',user_id:'123'};},'code','a'.repeat(32)),/oauth_token_invalid/);assert.equal(calls,1);
 await assert.rejects(exchangeThreadsCode(async()=>{throw Error('unexpected call');},'bad code','a'.repeat(32)),/oauth_input_invalid/);
});

import {verifiedSessionHash} from '../supabase/functions/ootd-social/threads-oauth';
import {parseSocialCallback} from '../admin-client/social-oauth-callback';
test('verified session binding survives token rotation and rejects other identities',async()=>{const owner='123',session='a2345678-1234-1234-1234-123456789abc';const jwt=(sub:string,sid:string,n:number)=>'header.'+Buffer.from(JSON.stringify({sub,session_id:sid,exp:n})).toString('base64url')+'.signature';assert.equal(await verifiedSessionHash(jwt(owner,session,1),owner),await verifiedSessionHash(jwt(owner,session,2),owner));await assert.rejects(verifiedSessionHash(jwt('other',session,1),owner),/oauth_session_invalid/);await assert.rejects(verifiedSessionHash(jwt(owner,'invalid',1),owner),/oauth_session_invalid/);});
test('callback accepts only the exact Studio route and a single valid state and code',()=>{const base='https://studio.ootd.web.id/integrasi/oauth/callback',state='a'.repeat(64);assert.deepEqual(parseSocialCallback(base+'?code=test&state='+state),{code:'test',state});assert.deepEqual(parseSocialCallback(base+'?error=access_denied'),{cancelled:true});assert.deepEqual(parseSocialCallback(base+'?code=test&code=second&state='+state),{cancelled:true});assert.equal(parseSocialCallback('https://ootd.web.id/integrasi/oauth/callback?code=test&state='+state),null);});

import {parseThreadsTokenResponse} from '../supabase/functions/ootd-social/threads-oauth';
test('Threads OAuth preserves exact 17-digit numeric account IDs before validation',async()=>{const id='17841412345678903',short='S'.repeat(40),long='L'.repeat(40);const raw='{"access_token":"'+short+'","user_id":'+id+'}';assert.equal(parseThreadsTokenResponse(raw).user_id,id);assert.equal(parseThreadsTokenResponse('{"user_id":"'+id+'"}').user_id,id);assert.equal(parseThreadsTokenResponse('{"user_id":123}').user_id,'123');assert.throws(()=>parseThreadsTokenResponse('{"user_id":1.7841412345678903e16}'),/oauth_account_invalid/);const result=await exchangeThreadsCode(async path=>path==='oauth/access_token'?parseThreadsTokenResponse(raw):{access_token:long},'code','a'.repeat(32));assert.equal(result.accountId,id);assert.equal(result.token,long);});
