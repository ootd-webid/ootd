import test from 'node:test';
import assert from 'node:assert/strict';
import {linkedSlug,productCopy} from '../supabase/functions/ootd-social/product-copy';
import {makeCaption} from '../supabase/functions/ootd-social/meta-publisher';
import {threadsPublicText} from '../supabase/functions/ootd-social/threads-adapter';

const buy='https://s.shopee.co.id/test?x=1&y=2';
const slug='tas-lila';
const footer='Beli di sini: '+buy+'\n\nLihat pilihan lainnya di OOTD: https://ootd.web.id/?produk='+slug;
test('Page and manual Facebook put the two links before the topical tags',()=>{
 const raw='Tas senada sama sepatu?\n\n#Tas #OOTD #afiliasi';
 const expected='Tas senada sama sepatu?\n\n'+footer+'\n\n#Tas #OOTD';
 for(const platform of ['facebook_reels','facebook_feed']){
  assert.equal(makeCaption({platform,product_slug:slug,affiliate_url:buy,caption:raw,comment_hashtags:[],content_kind:platform==='facebook_feed'?'photo':'reels'}),expected);
 }
 assert.equal(productCopy('facebook',raw,buy,slug),expected);
 assert.equal(productCopy('facebook',expected,buy,slug),expected);
});
test('Threads preserves both links, removes tags and budgets long Unicode copy',()=>{
 const raw='Gimana menurut kalian? #Tas\n\n#afiliasi\n'+buy;
 const expected='Gimana menurut kalian?\n\n'+footer;
 assert.equal(productCopy('threads',threadsPublicText(raw),buy,slug),expected);
 assert.equal(productCopy('threads',expected,buy,slug),expected);
 const long=productCopy('threads','🤍'.repeat(400),buy,slug);
 assert.ok(long.length<=500&&long.endsWith(footer)&&!long.includes('\uFFFD'));
 assert.equal(productCopy('threads','Tas ini',buy,null),'Tas ini\n\nBeli di sini: '+buy);
});

test('product relation accepts one object or one row and rejects ambiguous results',()=>{
 const product={slug:'tas-lila'};
 assert.equal(linkedSlug(product),product.slug);
 assert.equal(linkedSlug([product]),product.slug);
 for(const value of [null,undefined,[],[product,product],{slug:null}])assert.equal(linkedSlug(value),null);
});
