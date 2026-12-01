import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parseTheme,themeInit } from '../lib/theme-config';
import { parseStorefrontSettings,storefrontDefaults } from '../lib/storefront-config';
import { adminCsp } from '../lib/security-headers';
test('light default; only explicit dark preference enables dark',()=>{assert.equal(parseTheme(null),'light');assert.equal(parseTheme('auto'),'light');assert.equal(parseTheme('dark'),'dark');});
test('storefront settings use safe fallbacks and typed disclosure',()=>{assert.deepEqual(parseStorefrontSettings([]),storefrontDefaults);assert.equal(parseStorefrontSettings([{key:'hero_title',value:' '},{key:'affiliate_disclosure',value:false}]).disclosure,false);assert.equal(parseStorefrontSettings([{key:'hero_title',value:12}]).title,storefrontDefaults.title);assert.equal(parseStorefrontSettings([{key:'hero_title',value:'Pilihan hari ini'}]).title,'Pilihan hari ini');});
test('only the constant theme bootstrap hash is allowed by admin CSP',()=>{assert.ok(adminCsp('nonce').includes("'sha256-"+createHash('sha256').update(themeInit).digest('base64')+"'"));});

test('legacy untouched hero defaults map to current design; custom text remains intact',()=>{assert.deepEqual(parseStorefrontSettings([{key:'hero_title',value:'Outfit hari ini, sudah dipilihkan.'},{key:'hero_description',value:'Kurasi fashion pilihan dari berbagai toko online. Temukan, klik, dan beli langsung di marketplace favoritmu.'}]),storefrontDefaults);assert.equal(parseStorefrontSettings([{key:'hero_title',value:'Koleksi Baru'}]).title,'Koleksi Baru');});
