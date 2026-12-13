import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaFingerprint} from '../lib/media-dedup';
test('same content yields the same fingerprint regardless of filename and different bytes stay distinct',async()=>{
 const a=new Blob(['photo-a']),b=new Blob(['photo-a'],{type:'image/jpeg'}),c=new Blob(['photo-b']);
 assert.equal(await mediaFingerprint(a,100),await mediaFingerprint(b,100));
 assert.notEqual(await mediaFingerprint(a,100),await mediaFingerprint(c,100));
 await assert.rejects(mediaFingerprint(a,1));await assert.rejects(mediaFingerprint(new Blob(),100));
});
