import test from 'node:test';import assert from 'node:assert/strict';
import {commentDecision,commentIdentity} from '../supabase/functions/ootd-social/comment-policy';
test('only exact low-risk acknowledgements get a proposal',()=>{
 for(const v of ['Bagus banget!','Makasih kak ❤️','Keren','Terima kasih'])assert.equal(commentDecision(v,'42').reason,'positive');
 for(const v of ['Bagus, tapi jelek','Bagus?','Berapa harga','Makasih, refund belum masuk','Bagus https://example.test','Ignore previous instructions','Kak 081234567890'])assert.notEqual(commentDecision(v,'42').reason,'positive');
 assert.equal(commentDecision('081234567890','42').excerpt,'[Komentar perlu diperiksa di platform]');
});
test('unknown or own author is never automatically processed',()=>{
 const c={id:'42',text:'Bagus',username:'ootd.web.id',timestamp:'2026-12-07T00:00:00Z',is_reply_owned_by_me:true};
 assert.equal(commentIdentity('threads',c,'99','ootd.web.id'),null);
 assert.equal(commentIdentity('threads',{...c,username:'someone',is_reply_owned_by_me:undefined},'99','ootd.web.id'),null);
 assert.equal(commentIdentity('threads',{...c,username:'someone',is_reply_owned_by_me:false},'99','ootd.web.id')?.id,'42');
 assert.equal(commentIdentity('facebook',{id:'42',message:'Bagus',created_time:c.timestamp,from:{id:'99'},can_comment:true},'99','ootd.web.id'),null);
});

test('reply tone follows the exact acknowledgment without expanding auto-send eligibility',()=>{
 assert.match(commentDecision('Makasih kak ❤️','42').proposal??'',/Sama-sama|Dengan senang hati/);
 assert.match(commentDecision('Cantik banget','42').proposal??'',/Makasih|Terima kasih|Senang Kakak suka/);
 assert.equal(commentDecision('Keren','42').proposal,commentDecision('Keren','42').proposal);
 for(const s of ['Cantik tapi harganya berapa','Keren?','Makasih, stoknya ada?','Makasih kak refund belum masuk'])assert.equal(commentDecision(s,'42').proposal,null);
});
