import test from 'node:test';import assert from 'node:assert/strict';import {parseJournal} from '../supabase/functions/ootd-caption/journal-editorial';
const p={id:'11111111-1111-1111-1111-111111111111',name:'Jilbab bergo'};
const body='## Pilihan bahan\n\n'+('Pilih hijab sesuai aktivitas dan pertimbangkan cara merawat bahan kain sebelum membeli. '.repeat(15))+'\n\n## Padu padan\n\n'+('Sesuaikan pilihan warna dengan busana dan kenyamanan dalam kegiatan sehari hari. '.repeat(15));
const value={title:'Panduan Memilih Jilbab Bergo untuk Aktivitas Harian',excerpt:'Pertimbangkan bentuk, pilihan bahan dan cara memadukan hijab untuk kebutuhan sehari hari.',body,topic:'Panduan',product_ids:[p.id]};
test('journal rejects foreign product IDs, unsafe markup, repeated titles and short content',()=>{assert.ok(parseJournal(value,[p],[]));assert.equal(parseJournal({...value,product_ids:['unknown']},[p],[]),null);assert.equal(parseJournal({...value,body:body+' <script>alert(1)</script>'},[p],[]),null);assert.equal(parseJournal(value,[p],[{title:value.title}]),null);assert.equal(parseJournal({...value,body:'Singkat'},[p],[]),null);});

test('journal skips a second 12.12 headline in the latest articles',()=>{
 const article={...value,title:'12.12: Cara Memadukan Hijab Bergo'};
 assert.ok(parseJournal(article,[p],[]));
 assert.equal(parseJournal(article,[p],[{title:'Pilih Satu Busana Andalan Saat 12.12'}]),null);
});
