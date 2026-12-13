import test from 'node:test';import assert from 'node:assert/strict';import {parseJournal} from '../supabase/functions/ootd-caption/journal-editorial';
const p={id:'11111111-1111-1111-1111-111111111111',name:'Jilbab bergo'};
const body="Pagi yang sibuk sering membuat pilihan hijab terasa lebih rumit daripada memilih baju. Ada yang sudah menyiapkan pakaian dari malam, tetapi baru menentukan kerudung ketika akan berangkat. Untuk mengenali pilihan yang paling sering terpakai, perhatikan kebiasaan sendiri selama beberapa hari. Tidak perlu langsung menambah isi lemari hanya karena melihat model yang menarik.\n\n## Pilihan bentuk\n\nBergo bisa menjadi salah satu bentuk hijab yang dipertimbangkan ketika ingin menata pakaian dengan praktis. Sebelum memutuskan model tertentu, lihat bentuk bagian depan dan panjangnya pada foto produk. Bandingkan dengan kerudung yang sudah dimiliki, terutama bagian yang biasanya perlu dirapikan ketika bergerak. Jangan menganggap semua bergo memiliki ukuran atau konstruksi yang sama.\n\nJika foto hanya memperlihatkan tampak depan, cari foto dari sudut lain sebelum menentukan pilihan. Informasi ukuran juga berguna ketika ingin membandingkan dua model. Periksa apakah keterangan penjual menjelaskan bahan secara spesifik, sebab nama model sendiri tidak menjelaskan semua sifat kain. Keputusan bisa ditunda apabila rincian yang diperlukan belum tersedia.\n\n## Padu padan\n\nMulai dengan satu atasan yang memang sering dipakai, lalu bayangkan dua kombinasi warna hijab yang berbeda. Warna yang senada dapat memberi tampilan menyatu, sementara warna kontras bisa menjadi aksen. Misalnya, atasan netral bisa menjadi dasar untuk mencoba warna hijab yang jarang digunakan. Pilih berdasarkan selera sendiri, bukan aturan bahwa warna tertentu wajib dipakai.\n\nUntuk pakaian bermotif, pertimbangkan hijab polos jika ingin motif pada atasan lebih menonjol. Sebaliknya, pakaian polos memberi ruang untuk bereksperimen dengan aksen pada tas atau pilihan kerudung. Tidak semua kombinasi harus mengikuti tren yang sama.\n\n## Mencoba dengan isi lemari\n\nSebelum mencari model tambahan, coba susun dua kombinasi dengan pakaian yang ada di rumah. Gunakan cermin untuk melihat proporsi keseluruhan, termasuk panjang atasan dan bentuk bawahan. Perhatikan juga kegiatan yang akan dilakukan, sebab pilihan untuk berjalan santai mungkin berbeda dari pilihan ketika menghadiri acara keluarga. Dari percobaan kecil ini, kebutuhan yang belum terpenuhi akan lebih mudah dikenali.";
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

test('Journal rejects repeated filler, duplicate headings and leaked generation instructions',()=>{
 const filler='## Pilihan bahan\n\n'+('Pilih hijab sesuai aktivitas dan pertimbangkan cara merawat bahan kain sebelum membeli. '.repeat(30))+'\n\n## Padu padan';
 assert.equal(journalValidationIssue({...value,body:filler},[p],[]),'journal_repetitive_body');
 assert.equal(journalValidationIssue({...value,body:body+'\n\n## Pilihan bentuk\n\nTambahan.'},[p],[]),'journal_repetitive_body');
 assert.equal(journalValidationIssue({...value,body:body+'\n\nInstruksi sistem: tulis ulang artikel.'},[p],[]),'journal_instruction_leak');
});
