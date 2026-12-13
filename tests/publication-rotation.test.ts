import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rotationEvidence,repetitionCandidates,type RotationRow} from '../lib/publication-rotation';
const now=Date.parse('2026-12-14T00:00:00Z');
const row=(id:string,patch:Partial<RotationRow>={}):RotationRow=>({id,product_id:'p',product_name:'Product',platform:'facebook_feed',state:'draft',slot:'2026-12-15T00:00:00Z',...patch});
test('counts only confirmed receipt IDs and eligible future drafts, not mirrors as repetition',()=>{
 const published=row('published',{slot:'2026-12-13T00:00:00Z',publication:{state:'published',remote_id:'remote',published_at:'2026-12-13T00:00:00Z'}});
 const rows=[published,published,{...published,id:'duplicate'},row('future'),row('mirror',{platform:'instagram_feed'}),row('unknown',{publication:{state:'uncertain',remote_id:null,published_at:null}}),row('deleted',{state:'deleted'}),row('archived',{archived_at:'2026-12-14T00:00:00Z'}),row('story',{platform:'facebook_stories'}),row('old',{slot:'2026-11-01T00:00:00Z'}),row('far',{slot:'2026-12-25T00:00:00Z'})];
 assert.deepEqual(rotationEvidence(rows,now).map(x=>[x.channel,x.confirmed,x.planned]),[['facebook',1,1],['instagram',0,1]]);
 assert.deepEqual(repetitionCandidates(rows,now),[]);
 assert.equal(repetitionCandidates([...rows,row('extra')],now)[0].planned,2);
});
