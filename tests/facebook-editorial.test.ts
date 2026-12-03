import test from 'node:test';import assert from 'node:assert/strict';
import {formatFacebookEditorial,facebookEditorialPrompt} from '../supabase/functions/ootd-caption/facebook-editorial';
import {makeCaption,prepareMeta,type MetaTransport} from '../supabase/functions/ootd-social/meta-publisher';
const body='Padu padan sederhana bisa terlihat lebih menarik dengan satu warna dasar dan detail tekstur yang berbeda.';
test('Facebook branding is plain narrative and does not append an affiliate link',async()=>{
 const draft={editorial:true,platform:'facebook_text',content_kind:'text',caption:body,affiliate_url:'',comment_hashtags:[]};
 assert.equal(formatFacebookEditorial({caption:body}),body);
 assert.throws(()=>formatFacebookEditorial({caption:body+' https://example.com'}));
 assert.throws(()=>makeCaption({...draft,editorial:false}));
 assert.throws(()=>makeCaption({...draft,affiliate_url:'https://example.com'}));
 assert.match(facebookEditorialPrompt('education',[],'12:00'),/bukan iklan/);
 const calls:unknown[]=[];
 const transport:MetaTransport={get:async()=>({}),post:async(path,params)=>{calls.push({path,params});return {id:'123_456'};},upload:async()=>{},wait:async()=>{}};
 const prepared=await prepareMeta(transport,'123','456',draft,[]);
 assert.equal(calls.length,0);
 assert.deepEqual(await prepared.send(),{state:'published',id:'123_456'});
 assert.deepEqual(calls,[{path:'123/feed',params:{message:body}}]);
});
