import test from 'node:test';
import assert from 'node:assert/strict';
import {safeTitle} from '../supabase/functions/ootd-caption/product-seo.ts';
import {supportedDescription,usesSupportedFacts} from '../supabase/functions/ootd-caption/content-policy.ts';
import {marketData} from '../supabase/functions/ootd-caption/market-data.ts';
test('fashion titles preserve known identity while rejecting invented brands, fabrics and sizes',()=>{
 const original='PASHMINA KAOS RAYON AKBAR SUPER MELEYOT';
 assert.equal(safeTitle('Pashmina Kaos Rayon Akbar',original,original),'Pashmina Kaos Rayon Akbar');
 for(const title of ['Pashmina Katun Akbar','Pashmina Rayon Nike','Pashmina Rayon Akbar 200 x 90','Pashmina Rayon Anti Kusut'])assert.equal(safeTitle(title,original,original),original);
});
test('description accepts known facts but rejects invented attributes and lost negation',()=>{
 const source='Pashmina Akbar. Bahan rayon. Ukuran 180 x 75 cm. Warna hitam.';
 assert.equal(supportedDescription('Pashmina Akbar berbahan rayon dengan ukuran 180 x 75 cm. Tersedia pilihan warna hitam.',source),'Pashmina Akbar berbahan rayon dengan ukuran 180 x 75 cm. Tersedia pilihan warna hitam.');
 for(const value of ['Pashmina sutra premium','Ukuran 200 x 90 cm','Pashmina sejuk dan tidak menerawang'])assert.equal(supportedDescription(value,source),null);
 assert.equal(usesSupportedFacts('Katun premium','Bukan katun premium, bahan rayon'),false);
 assert.equal(supportedDescription('Beli https://example.com',source),null);
});
test('retired review data is ignored by the marketplace parser',()=>{assert.equal('reviews' in marketData({reviews:[{stars:5,text:'Legacy review'}]},true),false);});
