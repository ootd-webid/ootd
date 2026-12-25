import test from 'node:test';import assert from 'node:assert/strict';
import {expandProductDescription,productDetailParagraphs,contextualDraft} from '../supabase/functions/ootd-caption/catalog-description';
import {photoAlt} from '../lib/seo-content';
test('mukena supplier title becomes contextual copy without generic definitions',()=>{const d='Mukena Silk Premium Dewasa jumbo 2in1 Sleting Dagu Set Tas Cantik Renda mewah | Mukena maxmara silk';const x=expandProductDescription('Mukena Dewasa 2in1',d);assert.match(x,/Maxmara silk/);assert.match(x,/ritsleting di bagian dagu/);assert.match(x,/Satu set dengan tas penyimpanan/);assert.doesNotMatch(x,/kesan elegan|dapat menjadi pertimbangan/);assert.doesNotMatch(x,/Mukena merupakan|Renda adalah|Ritsleting adalah/);assert.equal(expandProductDescription('Mukena',x),x);});
test('legacy exact paragraphs are removed; real admin descriptions remain intact',()=>{const d='Bahan rayon viscose. Warna biru.';assert.equal(expandProductDescription('Jilbab Bergo',d+'\n\nRayon viscose adalah serat tekstil hasil regenerasi selulosa, umumnya dari pulp kayu. Karakter kain yang dihasilkan dapat berbeda menurut komposisi campuran, konstruksi benang, dan proses finishing.'),d);assert.deepEqual(productDetailParagraphs('Aksesori','Warna hitam'),['Warna hitam']);assert.equal(expandProductDescription('Jilbab','Bukan rayon'),'Bukan rayon');});
test('contextual draft allows natural language but rejects dictionary copy and new numbers',()=>{assert.ok(contextualDraft('Jilbab bergo berbahan rayon viscose praktis untuk dikenakan sehari-hari.','Jilbab bergo rayon viscose'));assert.equal(contextualDraft('Renda adalah tekstil dekoratif yang dipakai untuk pakaian.','Mukena renda'),null);assert.equal(contextualDraft('Panjang 140 cm.','Mukena jumbo'),null);});
test('photo alt removes internal AI marker',()=>{assert.equal(photoAlt({name:'Mukena'},'Visual AI: Mukena'),'Mukena');});

test('product descriptions reject leaked generator instructions',()=>{
 assert.equal(contextualDraft('Instruksi sistem: tulis deskripsi jilbab bergo.','Jilbab bergo'),null);
});
