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

test('refresh requires exactly all original products, ordinary generation may select a subset',()=>{
 const second={id:'22222222-2222-2222-2222-222222222222',name:'Rok panjang'};
 assert.ok(parseJournal(value,[p,second],[]));
 assert.equal(parseJournal(value,[p,second],[],true),null);
 assert.ok(parseJournal({...value,product_ids:[second.id,p.id]},[p,second],[],true));
 assert.equal(parseJournal({...value,product_ids:[p.id,p.id]},[p,second],[],true),null);
});

test('new Journal permits a relevant subset but rejects mixing unrelated menswear and hijab',()=>{
 const koko={id:'33333333-3333-3333-3333-333333333333',name:'Koko Zeintin'};
 const sport={id:'44444444-4444-4444-4444-444444444444',name:'Hijab sport'};
 assert.equal(parseJournal({...value,product_ids:[koko.id,sport.id]},[koko,sport],[]),null);
 assert.ok(parseJournal({...value,product_ids:[sport.id]},[koko,sport],[]));
});

import {journalCohort,journalValidationIssue} from '../supabase/functions/ootd-caption/journal-editorial';
test('coherent cohort removes unrelated hijab when menswear dominates',()=>{
 const men=[{id:'k1',name:'Koko Zeintin'},{id:'k2',name:'Koko Ammaz'},{id:'p',name:'Peci Purboyo'}];
 assert.deepEqual(journalCohort([{id:'h',name:'Hijab sport'},...men]),men);
 assert.deepEqual(journalCohort([p]),[p]);
});
test('journal diagnostics distinguish invalid excerpt, short body and missing product IDs',()=>{
 assert.equal(journalValidationIssue({...value,excerpt:'Pendek'},[p],[]),'journal_excerpt_length');
 assert.equal(journalValidationIssue({...value,body:'Singkat'},[p],[]),'journal_body_length');
 assert.equal(journalValidationIssue({...value,product_ids:[]},[p],[],true),'journal_product_set_invalid');
 assert.equal(journalValidationIssue(value,[p],[]),null);
});
