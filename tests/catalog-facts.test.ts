import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanCatalogIdentity,supportedCatalogClaims} from '../supabase/functions/ootd-caption/catalog-facts';
import {readyCaptions,productKeywords} from '../supabase/functions/ootd-caption/ready-captions';
import {contextualDraft} from '../supabase/functions/ootd-caption/catalog-description';
test('identity cleanup preserves factual words while removing supplier promotion',()=>{
 assert.equal(cleanCatalogIdentity('Luna Rok Rok panjang tanpa saku Terbaru viral'),'Luna Rok panjang tanpa saku');
 assert.equal(cleanCatalogIdentity('Sarung Wadimor gratis ongkir'), 'Sarung Wadimor');
});
test('shared fact guard rejects unsupported claims and multiple unsupported materials',()=>{
 assert.equal(supportedCatalogClaims('Rok berbahan bengalin.','Rok bangalin'),true);
 assert.equal(supportedCatalogClaims('Atasan katun dan satin.','Atasan katun'),false);
 assert.equal(supportedCatalogClaims('Rok berbahan katun.','Rok bukan katun'),false);
 assert.equal(contextualDraft('Blus berbahan linen.','Blus polka'),null);
});
test('ready copy uses explicit descriptive facts and avoids fabricated experience',()=>{
 const p={id:'p',name:'Luna Skirt',note:'Potongan semi A-line.',category:'Bawahan'};
 assert.equal(productKeywords(p).detail,'potongan semi A-line');
 const pack=readyCaptions(p);
 assert.match(pack.facebook[0],/potongan semi A-line/);
 assert.equal(productKeywords({...p,note:'Bukan potongan semi A-line.'}).detail,undefined);
 for(const [i,s] of pack.instagram.entries())assert.equal((s.match(/Link produk ada di bio\./g)||[]).length,i%3===1?1:0);
 assert.ok(pack.shopee.every(s=>s.length<=150));
});
