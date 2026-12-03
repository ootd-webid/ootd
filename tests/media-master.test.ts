import test from 'node:test';
import assert from 'node:assert/strict';
import {photoMasterPath,videoMasterPath,mediaExtension} from '../lib/media-master';
const p='11111111-1111-4111-8111-111111111111',id='22222222-2222-4222-8222-222222222222';
test('master paths are stable, private, and cannot escape product directories',()=>{assert.equal(photoMasterPath(p,{id,url:p+'/'+id+'-1080.webp'}),p+'/'+id+'-photo-master');assert.equal(videoMasterPath(p,p+'/'+id+'.mp4'),p+'/'+id+'-video-master');assert.equal(videoMasterPath(p,p+'/'+id+'.webm'),p+'/'+id+'-video-master');assert.throws(()=>videoMasterPath(p,'other/'+id+'.mp4'));assert.throws(()=>photoMasterPath(p,{id,url:'other/'+id+'-1080.webp'}));assert.equal(mediaExtension('video/mp4; codecs=avc1'),'mp4');assert.equal(mediaExtension('image/png'),'png');assert.equal(mediaExtension('text/html'),null);});
