import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shareProduct} from '../lib/attribution';
test('share uses the canonical storefront URL and encodes slugs',()=>{
 assert.equal(shareProduct('baju'),'https://ootd.web.id/?produk=baju&src=wa');
 assert.equal(new URL(shareProduct('baju&src=evil')).searchParams.get('produk'),'baju&src=evil');
});
