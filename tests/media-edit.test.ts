import test from 'node:test';
import assert from 'node:assert/strict';
import {photoPaths,validOwnedVideo,editedPhotoAlt,changeVideoPaths} from '../lib/media-edit';
const product='11111111-1111-4111-8111-111111111111',id='22222222-2222-4222-8222-222222222222';
test('photo cleanup is scoped to exact product and validated variant paths',()=>{const url=product+'/'+id+'-1080.webp';assert.deepEqual(photoPaths(product,{id,url}),[product+'/'+id+'-360.webp',url]);assert.throws(()=>photoPaths(product,{id,url:'other/'+id+'-1080.webp'}));});
test('video paths cannot escape product folder and replacement retains order',()=>{const path=product+'/'+id+'.mp4';assert.ok(validOwnedVideo(product,path));assert.equal(validOwnedVideo(product,'other/'+id+'.mp4'),false);assert.equal(validOwnedVideo(product,product+'/../'+id+'.mp4'),false);assert.deepEqual(changeVideoPaths(['a','b','c'],'b','d'),['a','d','c']);assert.deepEqual(changeVideoPaths(['a','b'],'a'),['b']);assert.throws(()=>changeVideoPaths(['a'],'b'));});
test('photo edits preserve existing AI provenance and reject forged markers',()=>{assert.equal(editedPhotoAlt('Visual AI: dress','Dress biru'),'Visual AI: Dress biru');assert.equal(editedPhotoAlt('Dress','Foto dress'),'Foto dress');assert.throws(()=>editedPhotoAlt('Dress','Visual AI: dress'));assert.throws(()=>editedPhotoAlt('Dress',''));});
