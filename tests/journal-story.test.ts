import test from 'node:test';
import assert from 'node:assert/strict';
import {storyLayout,renderStory} from '../supabase/functions/ootd-social/journal-story';

test('Journal Story keeps its CTA and summary inside the portrait safe area',()=>{
 const measure=(s:string,n:number)=>s.length*n*0.65;
 const rows=storyLayout('Pilihan busana '.repeat(15),'Ringkasan artikel '.repeat(30)+'https://example.org',measure);
 assert.equal(rows.at(-1)?.text,'Selengkapnya, klik link di bio');
 assert.ok(rows.every(r=>r.y>=250&&r.y<1650&&measure(r.text,r.size)<=900&&!r.text.includes('http')));
 assert.ok(rows.every((r,i)=>i===0||r.y>rows[i-1].y));
 assert.throws(()=>storyLayout('Judul','  ',measure));
});
test('Story produces a full size gradient with actual glyphs',()=>{
 const face={resolution:1000,glyphs:{'?':{ha:600,o:'m 0 0 l 400 0 l 400 700 l 0 700 l 0 0'}}};
 const r=renderStory(face,'Judul','Ringkasan');
 assert.deepEqual([r.width,r.height,r.data.length],[1080,1920,1080*1920*4]);
 assert.notEqual(r.data[0],r.data.at(-4));
 assert.ok(r.data.slice(300*1080*4,320*1080*4).some((v,i)=>i%4===0&&v===250));
});
