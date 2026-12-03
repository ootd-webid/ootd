import test from 'node:test';import assert from 'node:assert/strict';
import {formatThreadsDraft,threadsPrompt} from '../supabase/functions/ootd-caption/threads-strategy';
const draft={caption:'Coba padukan warna krem dengan cokelat untuk inspirasi outfit sehari-hari.',topic:'Inspirasi OOTD'};
test('Threads editorial and commercial captions use distinct affiliate policy',()=>{
 assert.equal(formatThreadsDraft(draft,'education','').caption,draft.caption);
 assert.equal(formatThreadsDraft(draft,'soft','https://example.com/p').caption,draft.caption+'\n\n#afiliasi\nhttps://example.com/p');
 assert.throws(()=>formatThreadsDraft(draft,'education','https://example.com/p'));
 assert.throws(()=>formatThreadsDraft({...draft,caption:draft.caption+' https://example.com'},'soft','https://example.com/p'));
 assert.throws(()=>formatThreadsDraft({...draft,topic:'#OOTD'},'education',''));
 assert.match(threadsPrompt('education',null,[],'08:00'),/Tanpa jualan/);
});
