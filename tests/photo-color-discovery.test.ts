import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pixelFamily,photoColorCandidates,matchesPhotoColor,recordedColorPhotoIndex} from '../lib/photo-color-discovery';
test('photo color estimates ignore transparent pixels and insignificant accents',()=>{
 assert.equal(pixelFamily(12,12,12),'hitam');
 assert.equal(pixelFamily(250,250,250),'putih');
 assert.equal(pixelFamily(25,50,180),'biru');
 assert.equal(pixelFamily(150,95,55),'cokelat');
 const pixels=new Uint8ClampedArray([...Array.from({length:8},()=>[25,50,180,255]).flat(),...Array.from({length:2},()=>[250,250,250,255]).flat(),255,0,0,0]);
 assert.deepEqual(photoColorCandidates(pixels),['biru','putih']);
 assert.deepEqual(photoColorCandidates(new Uint8ClampedArray([0,0,0,0])),[]);
});
test('color filter uses recorded variant names, not guesses from product images',()=>{
 assert.equal(matchesPhotoColor(['Navy'],'biru'),true);
 assert.equal(matchesPhotoColor(['Abu-abu'],'abu'),true);
 assert.equal(matchesPhotoColor(['Mixed navy pattern'],'biru'),false);
 assert.equal(matchesPhotoColor([],'biru'),false);
});

test('explicit variant labels support common Indonesian colors without guessing',()=>{
 assert.equal(matchesPhotoColor(['Coklat Tua'],'cokelat'),true);
 assert.equal(matchesPhotoColor(['Biru Dongker'],'biru'),true);
 assert.equal(matchesPhotoColor(['Mixed navy pattern'],'biru'),false);
 assert.equal(recordedColorPhotoIndex(['Navy'],[{alt:'Foto 1'},{alt:'Navy'}],'biru'),1);
 assert.equal(recordedColorPhotoIndex(['Navy'],[{alt:'Foto 1'},{alt:'Foto 2'}],'biru'),null);
 assert.equal(recordedColorPhotoIndex(['Navy'],[{alt:'Navy'},{alt:'Navy'}],'biru'),null);
});
