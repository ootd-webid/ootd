import test from 'node:test';import assert from 'node:assert/strict';import {cleanDescription} from '../supabase/functions/ootd-caption/clean-description';
test('remove marketplace promotion while preserving real product details',()=>{assert.equal(cleanDescription('Cek Gamis Zeyna Motif Bunga Mikro Premium Bumil & Busui Friendly dengan harga Rp71.999. Dapatkan di Shopee sekarang! https://s.shopee.co.id/abc #viral'),'Gamis Zeyna Motif Bunga Mikro Premium Bumil & Busui Friendly');assert.equal(cleanDescription('Bahan : Kaos Rayon\\nSize : 180x75\\nFinishing: Jahit'),'Bahan : Kaos Rayon\nSize : 180x75\nFinishing: Jahit');assert.equal(cleanDescription('Katun 100%, ukuran 120 cm, warna biru'),'Katun 100%, ukuran 120 cm, warna biru');assert.equal(cleanDescription('https://s.shopee.co.id/abc #ootd'),'');});
test('cleaning is idempotent',()=>{const x=cleanDescription('Cek Kaos rayon viral terbaru 2025 dengan harga Rp44.986!');assert.equal(cleanDescription(x),x);});

test('Lazada share text is cleaned consistently with other marketplaces',()=>{
 assert.equal(cleanDescription('Cek Peci Hitam dengan harga Rp75.000. Dapatkan di Lazada sekarang! https://s.lazada.co.id/a'),'Peci Hitam');
});
