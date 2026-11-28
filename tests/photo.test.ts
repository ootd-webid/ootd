import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { encodeProductPhoto,maxPhotoBytes } from '../lib/product-photo';
test('outputs two WebP sizes and strips input metadata',async()=>{
  const png=await sharp({create:{width:1400,height:1000,channels:3,background:'#fff'}}).png().withMetadata().toBuffer();
  const buffers=await encodeProductPhoto(png);
  const metadata=await Promise.all(buffers.map(b=>sharp(b).metadata()));
  assert.deepEqual(metadata.map(m=>[m.width,m.format,!!m.exif]),[[360,'webp',false],[1080,'webp',false]]);
});
test('rejects invalid, oversized and SVG files',async()=>{
  for(const input of [Buffer.from('invalid'),Buffer.alloc(maxPhotoBytes+1),Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')])
    await assert.rejects(encodeProductPhoto(input));
});
