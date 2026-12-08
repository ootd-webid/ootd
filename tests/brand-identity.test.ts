import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {brandMark,brandSymbol,brandWordmark,brandSiteName,brandName,brandTagline,brandSeoTitle} from '../lib/brand-mark';
import {brandIcon} from '../lib/brand-icons';
import {parseStorefrontSettings} from '../lib/storefront-config';
test('brand shares the approved tagline and geometry across surfaces',()=>{
 assert.equal(brandSiteName,'Outfit Of The Deen');
 assert.equal(brandName,'OOTD — Outfit Of The Deen');
 assert.equal(brandTagline,'Wear Your Values.');
 assert.equal(brandMark,brandSymbol+'<span class="brand-lockup"><span class="brand-subtitle">OUTFIT OF THE DEEN</span><span class="brand-slogan">'+brandTagline+'</span></span>');
 assert.ok(brandSymbol.includes('viewBox="-4 -4 72 72"'));
 assert.ok(brandSymbol.includes('<circle cx="50" cy="14" r="3.5" fill="#C4A26B"/>'));
 assert.ok(!brandMark.includes('cx="106"'));
 assert.ok(brandWordmark.includes('cx="106"'));
 assert.equal(brandSeoTitle,'Outfit Of The Deen | Fashion Muslim & Muslimah');
 const paths=[...brandSymbol.matchAll(/<path d="([^"]+)"/g)].map(m=>m[1]);assert.equal(paths.length,2);
 for(const file of ['app/icon.svg','app/icon-maskable.svg','app/studio-icon.svg','app/studio-icon-maskable.svg','app/brand-logo.svg','app/brand-social.svg']){
  const svg=readFileSync(file,'utf8');for(const path of paths)assert.ok(svg.includes(path),file+' preserves monogram');assert.ok(svg.includes('#C4A26B'));
 }
 const social=readFileSync('app/brand-social.svg','utf8');
 assert.ok(!social.includes('cx="106"'));assert.ok(social.includes(brandTagline));assert.ok(social.includes('OUTFIT OF THE DEEN'));
 for(const match of brandMark.matchAll(/<path d="([^"]+)"/g))assert.ok(social.includes(match[1]));
 assert.ok(brandMark.includes('currentColor'));assert.ok(brandSymbol.includes('currentColor'));
 assert.equal(parseStorefrontSettings([{key:'hero_title',value:'Discover Your Everyday Style.'}]).title,brandTagline);
 assert.equal(parseStorefrontSettings([{key:'hero_title',value:'Judul khusus'}]).title,'Judul khusus');
});
test('shared icons retain consistent stroke and favorite state',()=>{
 assert.ok(brandIcon('heart').includes('fill="none"'));assert.ok(brandIcon('heart',true).includes('fill="currentColor"'));
 for(const name of ['search','journal','moon','home','camera','sun'] as const){assert.ok(brandIcon(name).includes('viewBox="0 0 24 24"'));assert.ok(brandIcon(name).includes('stroke="currentColor"'));}
});

test('installed public and Studio icons differ only by approved palette',()=>{
 for(const suffix of ['.svg','-maskable.svg']){
  const publicIcon=readFileSync('app/icon'+suffix,'utf8'),studioIcon=readFileSync('app/studio-icon'+suffix,'utf8');
  assert.ok(publicIcon.includes('fill="#F7F5F0"')&&publicIcon.includes('stroke="#2F4A3C"'));
  assert.ok(studioIcon.includes('fill="#1D2421"')&&studioIcon.includes('stroke="#F7F5F0"'));
  assert.equal(publicIcon.replace('fill="#F7F5F0"','fill="#1D2421"').replace('stroke="#2F4A3C"','stroke="#F7F5F0"'),studioIcon);
 }
 assert.equal(readFileSync('app/brand-logo.svg','utf8'),readFileSync('app/icon.svg','utf8'));
});
