import test from 'node:test';
import assert from 'node:assert/strict';
import {journalCaption} from '../supabase/functions/ootd-social/journal-caption';
test('Journal uses only the matching article URL and keeps the CTA intact',()=>{
 const end='\n\nSelengkapnya di https://ootd.web.id/journal/padu-padan';
 assert.equal(journalCaption('padu-padan','Ringkasan artikel. https://example.com/p'),'Ringkasan artikel.'+end);
 const long=journalCaption('padu-padan','Warna lembut. '.repeat(100));
 assert.ok(long.endsWith(end)&&Array.from(long).length<=500);
 assert.throws(()=>journalCaption('../admin','test'));
 assert.throws(()=>journalCaption('artikel','  '));
});