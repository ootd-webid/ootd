import assert from 'node:assert/strict';
import test from 'node:test';
import { readOpenGraph } from '../lib/affiliate-preview';
test('reads Open Graph fields regardless of attribute order and decodes entities',()=>{
  assert.deepEqual(readOpenGraph('<meta content="A &amp; B" property="og:title"><meta property="og:image" content="/photo.jpg">','https://shopee.co.id/item'),{title:'A & B',image:'https://shopee.co.id/photo.jpg'});
});
test('discards non-HTTPS image suggestions',()=>{
  assert.equal(readOpenGraph('<meta property="og:image" content="data:text/html,x">','https://shopee.co.id/item').image,'');
});
