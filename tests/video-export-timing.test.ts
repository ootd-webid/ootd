import test from 'node:test';
import assert from 'node:assert/strict';
import {videoExportTiming,exportMaxSeconds} from '../lib/video-export-timing';
test('live WebM with absent duration is not mistaken for a long video',()=>{
 for(const duration of [Infinity,NaN,0]){
  const result=videoExportTiming(duration,1_200_000);
  assert.equal(result.known,false);assert.ok(Number.isFinite(result.bitrate));assert.ok(result.bitrate>0);
  assert.equal(result.timeout,(exportMaxSeconds+35)*1000);
 }
});
test('short and longer finite video exports have a duration-aware deadline',()=>{
 assert.equal(videoExportTiming(10,1_200_000).timeout,45_000);
 assert.equal(videoExportTiming(200,10_000_000).known,true);
 assert.throws(()=>videoExportTiming(601,25*1024*1024),/10 menit/);
});
