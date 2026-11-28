import { test } from 'node:test';
import assert from 'node:assert/strict';
import { customCoverId, coverPath, validCoverFile, MAX_COVER_BYTES } from '../lib/outfit-cover';
const id = '550e8400-e29b-41d4-a716-446655440000';
test('custom cover uses a strict local UUID path', () => {
  assert.equal(customCoverId('/sampul/'+id), id);
  for(const value of [null,'/foto/'+id,'https://example.com/sampul/'+id,'/sampul/../'+id,'/sampul/'+id+'?x=1']) assert.equal(customCoverId(value),null);
  assert.equal(coverPath(id),'outfit-covers/'+id+'.webp');
});
test('cover accepts only bounded raster uploads',()=>{
  assert.equal(validCoverFile({size:MAX_COVER_BYTES,type:'image/webp'}),true);
  for(const file of [{size:0,type:'image/png'},{size:MAX_COVER_BYTES+1,type:'image/jpeg'},{size:100,type:'image/svg+xml'}]) assert.equal(validCoverFile(file),false);
});
