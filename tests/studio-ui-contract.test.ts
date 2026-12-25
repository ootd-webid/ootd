import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const layout=readFileSync(new URL('../admin-client/studio-layout.css',import.meta.url),'utf8');
const products=readFileSync(new URL('../admin-client/products.tsx',import.meta.url),'utf8');

test('studio toast auto-dismisses and stays dismissible',()=>{
  assert.match(products,/TOAST_DISMISS_MS=\d+;/);
  assert.match(products,/setTimeout\(onDismiss,TOAST_DISMISS_MS\)/);
  assert.match(products,/clearTimeout\(timer\)/);
  assert.match(products,/className="studio-toast" role="status"/);
  assert.match(products,/aria-label="Tutup notifikasi"/);
});

test('reduced motion contract exists for the studio workspace',()=>{
  assert.match(layout,/@media\(prefers-reduced-motion:reduce\)\s*\{[^}]*\.admin-workspace[^}]*transition:none/);
});

test('breakpoint tiers are documented and deduplicated',()=>{
  assert.match(layout,/Canonical widths: 700 \/ 820 \/ 1050/);
  // The consolidated section is the single home of the alias blocks.
  const aliases=(layout.match(/alias of the \d+px tier/g)??[]).length;
  assert.equal(aliases,2);
  assert.equal((layout.match(/max-width:980px/g)??[]).length,1,'980px block must not be duplicated');
  assert.equal((layout.match(/max-width:850px/g)??[]).length,1,'850px block must not be duplicated');
});
