import test from 'node:test';import assert from 'node:assert/strict';
import {expandProductDescription,productDetailParagraphs} from '../supabase/functions/ootd-caption/catalog-description';
import {photoAlt} from '../lib/seo-content';
test('bergo rayon viscose describes model and fibre without inventing specs',()=>{const n='Jilbab Bergo',d='Bahan rayon viscose. Warna biru.';const x=expandProductDescription(n,d);assert.ok(x.startsWith(d));assert.match(x,/Rayon viscose adalah/);assert.match(x,/Jilbab bergo merupakan hijab instan/);assert.doesNotMatch(x,/100%|dijamin/);assert.equal(expandProductDescription(n,x),x);});
test('unknown materials are not invented; negated rayon not enriched',()=>{assert.deepEqual(productDetailParagraphs('Aksesori','Warna hitam'),['Warna hitam']);assert.equal(productDetailParagraphs('Jilbab','Bukan rayon').length,1);});
test('photo alt removes the internal AI marker',()=>{assert.equal(photoAlt({name:'Mukena'},'Visual AI: Mukena'),'Mukena');});
