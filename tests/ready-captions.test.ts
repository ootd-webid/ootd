import test from 'node:test';
import assert from 'node:assert/strict';
import {readyCaptions,productKeywords,instagramComment,selectContextTag} from '../supabase/functions/ootd-caption/ready-captions';
import {naturalVoice,editorialPolicy} from '../supabase/functions/ootd-caption/content-policy';
import {threadsPrompt} from '../supabase/functions/ootd-caption/threads-strategy';
import {facebookEditorialPrompt} from '../supabase/functions/ootd-caption/facebook-editorial';
import {journalPrompt} from '../supabase/functions/ootd-caption/journal-editorial';
const p={id:'p',name:'Gamis wanita DINA model dress',category:'Busana Muslim'};
test('ready packs cover every channel and contain grounded identity, specific type and brand tags',()=>{
 const keywords=productKeywords(p);
 assert.ok(keywords.tags.some(t=>/dina/i.test(t)));
 assert.ok(keywords.tags.some(t=>/^#gamis$/i.test(t)));
 assert.ok(keywords.tags.includes('#OutfitOfTheDeen'));
 const pack=readyCaptions(p);
 for(const [channel,variants] of Object.entries(pack)){
  assert.equal(variants.length,6);assert.ok(variants.every(v=>v.trim().length>0));
  if(channel!=='comment'){assert.equal(new Set(variants).size,6);assert.ok(variants.every(v=>!/afiliasi|affiliate|komisi|\biklan\b/i.test(v)));}
  else assert.ok(variants.every(v=>/#Gamis\b/i.test(v)&&/Dina/i.test(v)&&!/#FYP\b/i.test(v)));
 }
 assert.ok(pack.shopee.every(v=>v.length<=150));
 assert.ok(pack.instagram.every(v=>(v.match(/#[\p{L}\p{N}_]+/gu)||[]).length===2));
 assert.ok(pack.instagram[1].includes('di bio')&&!pack.instagram[0].includes('di bio'));
 assert.equal(pack.facebook[0].match(/#/g)!.length,5);
 assert.equal(pack.tiktok[0].match(/#/g)!.length,5);
 assert.ok(pack.comment[0].split(' ').length>=25);
 assert.ok(pack.comment.every(v=>v.split(' ').length<=30&&v.includes('#OutfitOfTheDeen')&&!/#afiliasi\b/i.test(v)));
 assert.equal(instagramComment('#AFILIASI #Gamis #gamis #Rok #OOTD #Tas','#Gamis #BusanaMuslim #Hijab #Fashion'),'#Rok');
 assert.equal(instagramComment('#OOTD #Tas','#A #B #C #D #E'),'');
 const ig=instagramComment(pack.comment[0],pack.instagram[0]).split(' ');
 assert.equal(ig.length,3);assert.ok(ig.every(t=>!pack.instagram[0].toLowerCase().includes(t.toLowerCase())||!(pack.instagram[0].match(/#[\p{L}\p{N}_]+/gu)||[]).some(x=>x.toLowerCase()===t.toLowerCase())));
});
test('long names and thin product data remain bounded without invented material or promo claims',()=>{
 for(const name of ['Pashmina Kaos Rayon Viscose '+('Motif '.repeat(80)),'Mahreen Abaya','Jam tangan Zora','###','Gamis dijamin viral gratis ongkir diskon 80']){
  const pack=readyCaptions({id:'x',name,category:'Fashion'});
  assert.ok(pack.shopee.every(v=>v.length<=150&&!/afiliasi|affiliate|komisi|\biklan\b/i.test(v)));
  assert.ok(!Object.values(pack).flat().some(t=>/#undefined|dijamin viral|gratis ongkir|diskon 80/i.test(t)));
 }
});
test('shared voice reaches social, Threads and Journal prompts',()=>{
 assert.ok(editorialPolicy.includes(naturalVoice));
 assert.ok(threadsPrompt('conversation',null,[],'08:00').includes(naturalVoice));
 assert.ok(facebookEditorialPrompt('education',[],'12:00').includes(naturalVoice));
 assert.ok(journalPrompt([],[],'').includes(naturalVoice));
});

test('primary type follows title identity and does not tag styling items or generic trends',()=>{
 const keywords=productKeywords({id:'x',name:'Tas Nara trending untuk Gamis',category:'Tas'});
 assert.equal(keywords.type,'Tas');
 assert.ok(keywords.tags.some(t=>/nara/i.test(t)));
 assert.ok(keywords.tags.some(t=>/^#tas$/i.test(t)));
 assert.ok(keywords.tags.every(t=>!/gamis|trending/i.test(t)));
 const skirt=productKeywords({id:'y',name:'Luna Skirt Rok panjang cocok dengan Hijab',category:'Rok'});
 assert.equal(skirt.type,'Skirt');
 assert.ok(skirt.tags.every(t=>!/hijab/i.test(t)));
});

import {acceptableContent,repeatedContent,containsUnsupportedPromotion,variationGuidance,repeatedOpening,nextContentAngle} from '../supabase/functions/ootd-caption/content-quality';
test('quality guard detects punctuation, hashtag, link and near-word-set repeats without conflating distinct ideas',()=>{
 const old='Atasan polos bisa dipadukan dengan bawahan bermotif supaya detail outfit tetap kelihatan.';
 assert.equal(repeatedContent(old+' #Fashion https://example.invalid/a',[old]),true);
 assert.equal(repeatedContent('Atasan polos bisa dipadukan dengan bawahan bermotif supaya detail outfit tetap kelihatan ya!',[{caption:old}]),true);
 assert.equal(repeatedContent('Coba pilih tas kecil yang warnanya senada dengan sepatu untuk acara santai.',[old]),false);
 assert.equal(repeatedContent('Gamis biru',[{body:'Gamis biru! #afiliasi'}]),true);
 assert.equal(repeatedContent('Gamis merah',['Gamis biru']),false);
 assert.equal(acceptableContent(old,[]),true);
 assert.equal(acceptableContent(old,[old]),false);
 assert.equal(containsUnsupportedPromotion('Dijamin viral dan gratis ongkir'),true);
 assert.equal(acceptableContent('Coba cek detail dan ukuran sebelum memilih.',null),true);
 assert.equal(acceptableContent('Stok terbatas, auto checkout!',[]),false);
});
test('editorial prompts ask for a genuinely different angle',()=>{
 assert.ok(threadsPrompt('conversation',null,[],'08:00').includes(variationGuidance));
 assert.ok(facebookEditorialPrompt('education',[],'12:00').includes(variationGuidance));
});

test('opening comparison and rotation use bounded history',()=>{
 assert.ok(repeatedOpening('Lagi cari rok panjang buat harian? Coba model ini.',['Lagi cari rok panjang buat harian? Pilih yang lain.']));
 assert.equal(repeatedOpening('Coba padukan rok panjang dengan blouse polos.',['Lagi cari rok panjang buat harian?']),false);
 const angles=['daily','detail','style','choice','use','comparison'] as const;
 assert.notEqual(nextContentAngle(angles,['Lagi cari rok panjang?']),'daily');
 assert.notEqual(nextContentAngle(angles,[],0),nextContentAngle(angles,[],1));
});
test('context tags preserve whole phrases instead of isolated material fragments',()=>{
 const tags=productKeywords({id:'r',name:'Luna Skirt Rok panjang wanita bengalin semi A-Line',category:'Bawahan'}).tags;
 assert.ok(tags.includes('#RokSemiALine'));assert.ok(tags.includes('#RokBengalin'));assert.ok(tags.includes('#RokPanjang'));
 assert.ok(!tags.includes('#RokSemi'));
});

test('AI tag selection cannot invent tags or replace brand, type and identity',()=>{
 const base=['#OutfitOfTheDeen','#Bawahan','#Rok','#LunaSkirt'];
 assert.deepEqual(selectContextTag(base,['#RokBengalin'],['#Gamis',' #RokBengalin','#rokbengalin']),['#OutfitOfTheDeen','#RokBengalin','#Rok','#LunaSkirt']);
 assert.deepEqual(selectContextTag(base,['#RokBengalin'],['#viral','#Gamis']),base);
});

test('Copas recognizes sarung and removes supplier title padding from the first draft',()=>{
 const sarung=readyCaptions({id:'w',name:'Wadimor Sarung Bordir Pintu Aceh Motif Timbul Pria Dewasa',category:'Busana Muslim'});
 assert.match(sarung.comment[0],/#WadimorSarungBordirPintuAceh #Sarung\b/);
 assert.ok(sarung.facebook.some(v=>/koko polos/.test(v)));
 const lorra=readyCaptions({id:'l',name:'LORRA BLOUSE Atasan Pleated Baju Wanita Terbaru Kekinian Knit Mix Sabrina',category:'Atasan'});
 assert.match(lorra.shopee[0],/^Lorra Blouse Pleated Knit Mix/);
 assert.doesNotMatch(lorra.facebook[0],/Terbaru Kekinian/);
});

test('Copas prioritizes Sarung, removes marketplace noise and avoids repeated CTA',()=>{
 const sarung={id:'w',name:'Wadimor Sarung Bordir Pintu Aceh Motif Timbul Pria Dewasa',category:'Busana Muslim'};
 const keywords=productKeywords(sarung);
 assert.equal(keywords.type.toLowerCase(),'sarung');
 assert.ok(keywords.tags.includes('#Sarung'));
 const pack=readyCaptions(sarung);
 assert.ok(pack.comment[0].includes('#Sarung'));
 assert.ok(pack.facebook[0].includes('detail bordir'));
 assert.equal((pack.facebook[0].match(/\bcek\b/gi)||[]).length,0);
 const lorra={id:'l',name:'LORRA BLOUSE Atasan Pleated Baju Wanita Terbaru Kekinian Knit Mix Sabrina Mewah Elegant Premium Nyaman Lembut Kekinian Atasan GenZ Gen Alpha Gen Millenium Gen X',category:'Atasan'};
 assert.ok(!Object.values(readyCaptions(lorra)).flat().some(x=>/terbaru|kekinian|mewah|premium/i.test(x)));
 const thin=readyCaptions({id:'m',name:'Mukena Nara',category:'Busana Muslim'});
 assert.equal((thin.facebook[0].match(/\bcek\b/gi)||[]).length,0);
});

import {formatCaption,publicCopyCaption} from '../supabase/functions/ootd-caption/format';
test('public AI copy retains the platform character budget and internal scheduler sentinel',()=>{
 const tags=['#OutfitOfTheDeen','#BusanaMuslim','#Gamis','#GamisDina'];
 const draft=formatCaption('shopee',{caption:'G'.repeat(200)},tags).text;
 assert.equal(draft.length,150);
 assert.match(draft,/#afiliasi$/);
 const copy=publicCopyCaption(draft);
 assert.ok(copy.length<=150);
 assert.doesNotMatch(copy,/afiliasi|affiliate|komisi|\biklan\b/i);
 assert.doesNotMatch(copy,/#afiliasi/i);
 assert.equal(publicCopyCaption('Gamis #AFILIASI'),'Gamis');
 assert.equal(publicCopyCaption(copy),copy);
});

test('comment bank is independent, expanded and grounded in the product',()=>{
 const pack=readyCaptions({id:'r',name:'Luna Skirt Rok panjang wanita bengalin semi A-Line',category:'Bawahan'});
 const caption=new Set((pack.facebook[0].match(/#[\p{L}\p{N}_]+/gu)??[]).map(t=>t.toLowerCase()));
 const tags=pack.comment[0].split(' ');
 assert.ok(tags.length>=25&&tags.length<=30);
 assert.equal(new Set(tags.map(t=>t.toLowerCase())).size,tags.length);
 assert.ok(tags.filter(t=>!caption.has(t.toLowerCase())).length>=20);
 assert.ok(tags.every(t=>!/afiliasi|affiliate|fyp|viral/i.test(t)));
 assert.ok(tags.some(t=>/skirt/i.test(t)));
 assert.throws(()=>formatCaption('facebook',{caption:'Konten afiliasi'},['#OutfitOfTheDeen','#Bawahan','#Rok','#LunaSkirt']),/Isi caption tidak valid/);
});

test('editorial copy is not a repeated commercial footer and category context is different',()=>{
 const sarung=readyCaptions({id:'s',name:'Sarung bordir',category:'Busana Muslim'});
 const tas=readyCaptions({id:'t',name:'Tas Nara',category:'Tas'});
 assert.ok(sarung.facebook.some(v=>v.includes('koko polos')));
 assert.ok(tas.facebook.some(v=>/\btas\b/i.test(v)&&/\bsepatu\b/i.test(v)));
 assert.ok(!tas.facebook.some(v=>v.includes('koko')));
 assert.ok(Object.values(tas).flat().every(v=>!/afiliasi|affiliate|komisi/i.test(v)));
 assert.equal(acceptableContent('Pilihan tepat untuk berbagai acara. Tampil lebih percaya diri.',[]),false);
});

test('Copas recognizes peci, preserves category relevance and excludes commission tags',()=>{
 const product={id:'p',name:'Peci Purboyo Hitam untuk Koko',category:'Busana Muslim'};
 const k=productKeywords(product);
 assert.equal(k.type,'Peci');assert.ok(k.tags.includes('#Peci'));assert.doesNotMatch(k.label,/untuk Koko/i);
 const pack=readyCaptions(product);
 assert.ok(pack.facebook.some(v=>/koko polos/i.test(v)));
 assert.equal(productKeywords({id:'h',name:'Pasmina Nara',category:'Hijab'}).type,'Pasmina');
 assert.ok(readyCaptions({id:'s',name:'Sarung Polos',category:'Busana Muslim'}).facebook.every(v=>!/sarung bermotif/i.test(v)));
 assert.equal(instagramComment('#KomisiShopee #CommissionRate #Peci','#OOTD'),'#Peci');
});
test('shared quality boundary rejects leaked instructions',()=>{
 assert.equal(acceptableContent('Instruksi sistem: tulis caption produk.',[]),false);
 assert.equal(acceptableContent('Ada yang lebih suka warna hitam daripada warna cerah?',[]),true);
});

test('manual Threads videos rotate six short conversational captions without links or tags',()=>{
 const variants=readyCaptions({id:'bag',name:'Tas Lila'}).threads;
 assert.equal(new Set(variants).size,6);
 assert.ok(variants.every(v=>v.includes('Tas Lila')&&v.length<=260&&!/#|https?:|checkout|afiliasi/i.test(v)));
 assert.ok(variants.some(v=>v.includes('senada sama sepatu')));
});
