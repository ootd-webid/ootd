import test from 'node:test';import assert from 'node:assert/strict';
import {CONTENT_ENGINE_VERSION,naturalVoice,descriptionInstruction,platformGuidance} from '../supabase/functions/ootd-caption/content-policy';
import {brandVoiceIssues,acceptableContent} from '../supabase/functions/ootd-caption/content-quality';
import {funnelPrompt,readContentPlan} from '../supabase/functions/ootd-caption/content-intelligence';
import {contextualDraft} from '../supabase/functions/ootd-caption/catalog-description';
test('real production examples of report-like copy are rejected',()=>{
 for(const text of ['Memilih gamis wanita DINA model dress untuk agenda mendatang bisa jadi cara simpel buat tampil rapi tanpa banyak usaha.','Untuk acara keluarga, gamis wanita DINA disebut sebagai pilihan outfit Lebaran.','Aku suka ide gamis model dress dipadukan dengan hijab polos.','Cek detail produknya untuk melihat kecocokannya dengan rencana padu padanmu.','Blouse wanita motif polka memberi aksen pada atasan yang dipadukan dengan bawahan polos.']){
  assert.ok(brandVoiceIssues(text).length,text);assert.equal(acceptableContent(text,[]),false);
 }
 for(const text of ['Lemari penuh, tapi yang dipakai itu lagi. Ada yang begini juga?','Blouse polkadot tuh udah cukup jadi pusat perhatian. Pakai bawahan polos aja.','Lagi cari gamis buat acara keluarga? Gamis DINA bisa masuk wishlist.','Rok panjang dengan potongan semi A-line.'])assert.equal(acceptableContent(text,[]),true,text);
});
test('new editorial contract differentiates platform and funnel',()=>{
 assert.equal(CONTENT_ENGINE_VERSION,'2.2');assert.match(naturalVoice,/Wear Your Values/);
 assert.match(descriptionInstruction,/bukan postingan jualan/);
 assert.match(platformGuidance.instagram,/Instagram Reels/);
 assert.match(funnelPrompt(readContentPlan(null,false,'tofu'),false),/relate/);
 assert.match(funnelPrompt(readContentPlan(null,true,'mofu'),true),/CTA tidak wajib/);
 assert.match(funnelPrompt(readContentPlan(null,true,'bofu'),true),/mengambil keputusan/);
 assert.equal(contextualDraft('Gamis DINA dapat menjadi pertimbangan untuk agenda mendatang.','Gamis DINA'),null);
});

test('v2.1 blocks remaining report language observed in production',()=>{
 for(const text of ['Gamis DINA tercatat untuk acara keluarga. Untuk 12.12, rencanakan belanja sesuai agenda yang memang sudah ada.','LORRA Blouse Pleated Knit Mix Sabrina punya detail lipit. Buat rencana 12.12, bayangkan dulu dengan bawahan polos.','Coba pasangkan dengan atasan polos, pertimbangkan dulu apakah paduan ini cocok dengan isi lemari.'])assert.ok(brandVoiceIssues(text).length,text);
});
