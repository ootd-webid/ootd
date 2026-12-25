import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { parseTheme,themeInit,themeKey } from '../lib/theme-config';
import { parseStorefrontSettings,storefrontDefaults,recommendationSettings } from '../lib/storefront-config';
test('light default; only explicit dark preference enables dark',()=>{assert.equal(parseTheme(null),'light');assert.equal(parseTheme('auto'),'light');assert.equal(parseTheme('dark'),'dark');});
test('storefront settings use safe fallbacks and typed disclosure',()=>{assert.deepEqual(parseStorefrontSettings([]),storefrontDefaults);assert.equal(parseStorefrontSettings([{key:'hero_title',value:' '},{key:'affiliate_disclosure',value:false}]).disclosure,false);assert.equal(parseStorefrontSettings([{key:'hero_title',value:12}]).title,storefrontDefaults.title);assert.equal(parseStorefrontSettings([{key:'hero_title',value:'Pilihan hari ini'}]).title,'Pilihan hari ini');});

test('legacy untouched hero defaults map to current design; custom text remains intact',()=>{assert.deepEqual(parseStorefrontSettings([{key:'hero_title',value:'Outfit hari ini, sudah dipilihkan.'},{key:'hero_description',value:'Kurasi fashion pilihan dari berbagai toko online. Temukan, klik, dan beli langsung di marketplace favoritmu.'}]),storefrontDefaults);assert.equal(parseStorefrontSettings([{key:'hero_title',value:'Koleksi Baru'}]).title,'Koleksi Baru');});

test('shared pre-paint bootstrap follows the same theme policy and storage key',()=>{
 for(const stored of [null,'auto','light','dark','invalid']){
  const document={documentElement:{dataset:{theme:'light'}}};
  runInNewContext(themeInit,{document,localStorage:{getItem:(key:string)=>{assert.equal(key,themeKey);return stored;}}});
  assert.equal(document.documentElement.dataset.theme,parseTheme(stored));
 }
 const document={documentElement:{dataset:{theme:'light'}}};
 runInNewContext(themeInit,{document,localStorage:{getItem:()=>{throw Error('storage blocked');}}});
 assert.equal(document.documentElement.dataset.theme,'light');
});

test('owner recommendation flag defaults on and preserves other quick-filter settings',()=>{
 assert.equal(parseStorefrontSettings([]).recommendations,true);
 const value=recommendationSettings(['legacy'],false);
 assert.deepEqual(value,['legacy','disable_personal_recommendations']);
 assert.equal(parseStorefrontSettings([{key:'quick_filters',value}]).recommendations,false);
 assert.deepEqual(recommendationSettings(value,true),['legacy']);
});
