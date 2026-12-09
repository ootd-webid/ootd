import test from 'node:test';import assert from 'node:assert/strict';
import {formatThreadsDraft,threadsPrompt,hasBureaucraticThreadsVoice} from '../supabase/functions/ootd-caption/threads-strategy';
const draft={caption:'Coba padukan warna krem dengan cokelat untuk inspirasi outfit sehari-hari.',topic:'Inspirasi OOTD'};
test('Threads editorial and commercial captions use distinct affiliate policy',()=>{
 assert.equal(formatThreadsDraft(draft,'education','').caption,draft.caption);
 assert.equal(formatThreadsDraft(draft,'soft','https://example.com/p').caption,draft.caption+'\n\n#afiliasi\nhttps://example.com/p');
 assert.throws(()=>formatThreadsDraft(draft,'education','https://example.com/p'));
 assert.throws(()=>formatThreadsDraft({...draft,caption:draft.caption+' https://example.com'},'soft','https://example.com/p'));
 assert.throws(()=>formatThreadsDraft({...draft,topic:'#OOTD'},'education',''));
 assert.match(threadsPrompt('education',null,[],'08:00'),/Tanpa jualan/);
});

test('Threads flags the stiff openings in recent posts and accepts conversational observations',()=>{
 for(const caption of [
  'Saat merencanakan belanja, pilih pakaian yang bisa memberi lebih dari satu tampilan.',
  'Sebelum memilih gamis untuk silaturahmi, tentukan dulu detail yang ingin jadi fokus.',
  'Sebelum menambah outfit ke lemari, coba pikirkan warna yang paling sering kamu pakai.',
  'Inner dan outer lepas pasang. Cek detail produknya sebelum memilih.',
 ])assert.equal(hasBureaucraticThreadsVoice(caption),true,caption);
 for(const caption of [
  'Yang aku suka dari Abaya Salamah, outer-nya bisa dilepas. Aku kepikiran pakai outer-nya sama dress polos.',
  'Payetnya udah cukup jadi aksen. Buat Gamis Dhelisa, aku pilih hijab polos biar detailnya tetap kelihatan.',
  'Aku sering balik ke hitam kalau lagi bingung padu padan. Kamu punya warna andalan juga?',
 ])assert.equal(hasBureaucraticThreadsVoice(caption),false,caption);
});
