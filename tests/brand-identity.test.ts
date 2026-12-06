import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {brandMark,brandSymbol,brandTagline,brandSeoTitle} from '../lib/brand-mark';
test('brand shares the approved tagline and geometry across surfaces',()=>{
 assert.equal(brandTagline,'Discover Your Everyday Style.');
 assert.ok(brandMark.includes(brandTagline));assert.ok(brandSeoTitle.includes('Discover Your Everyday Style'));
 const symbol=brandSymbol.match(/<path d="([^"]+)"/)?.[1];assert.ok(symbol);
 for(const file of ['app/icon.svg','app/brand-logo.svg','app/brand-social.svg'])assert.ok(readFileSync(file,'utf8').includes(symbol));
 assert.ok(brandMark.includes(symbol));assert.ok(brandMark.includes('currentColor'));
});
