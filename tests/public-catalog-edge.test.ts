import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validPhotoRoute,validSignedPhoto} from '../lib/public-edge';
const id='11111111-1111-4111-8111-111111111111';
const origin='https://iwpnvfoyjxhgaiegnaza.supabase.co';
test('public image requests accept only local photo or cover UUID routes',()=>{assert.equal(validPhotoRoute('/foto/'+id+'?size=small'),true);assert.equal(validPhotoRoute('/sampul/'+id),true);for(const p of ['/foto/../secret','https://evil.invalid/foto/'+id,'/foto/'+id+'?size=large','/go/'+id])assert.equal(validPhotoRoute(p),false);});
test('signed images must remain inside the project private bucket',()=>{assert.equal(validSignedPhoto(origin+'/storage/v1/object/sign/fashion-images/file.webp?token=test',origin),true);for(const p of ['https://evil.invalid/storage/v1/object/sign/fashion-images/file.webp?token=test',origin+'/storage/v1/object/sign/other/file.webp?token=test',origin+'/storage/v1/object/sign/fashion-images/file.webp',origin+'/storage/v1/object/public/fashion-images/file.webp?token=test'])assert.equal(validSignedPhoto(p,origin),false);});
