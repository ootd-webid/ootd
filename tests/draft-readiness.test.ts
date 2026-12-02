import test from 'node:test';
import assert from 'node:assert/strict';
import {draftReadiness} from '../admin-client/draft-readiness';
const now=Date.parse('2026-12-03T00:00:00Z');
const draft={caption:'Caption',affiliate_url:'https://shopee.co.id/test',slot:'2026-12-04T00:00:00Z',platform:'facebook_feed',state:'draft'};
test('text draft checks product and connection even without media',()=>{
 assert.deepEqual(draftReadiness(draft,'text',[],[],true,true,true,now),[]);
 assert.ok(draftReadiness(draft,'text',[],[],false,true,true,now).includes('Produk dan media belum terverifikasi.'));
 assert.ok(draftReadiness(draft,'text',[],[],true,false,false,now).length>=2);
});
test('missing media and wrong kind cannot be marked complete',()=>{
 assert.ok(draftReadiness(draft,'reels',['a'],[{path:'a',type:'photo',url:'signed'}],true,true,true,now).length);
 assert.ok(draftReadiness(draft,'multi',['a','a'],[{path:'a',type:'photo',url:'signed'}],true,true,true,now).length);
 assert.ok(draftReadiness(draft,'photo',['a'],[{path:'a',type:'photo',url:null}],true,true,true,now).length);
 assert.deepEqual(draftReadiness(draft,'photo',['a'],[{path:'a',type:'photo',url:'signed'}],true,true,true,now),[]);
});
test('overdue and archived drafts require attention',()=>{
 const issues=draftReadiness({...draft,slot:'2026-12-01T00:00:00Z',archived_at:'2026-12-02T00:00:00Z'},'text',[],[],true,true,true,now);
 assert.ok(issues.includes('Jadwal telah lewat.'));
 assert.ok(issues.includes('Draf diarsipkan.'));
});
