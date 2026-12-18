import test from 'node:test';
import assert from 'node:assert/strict';
import {readSpeechPcm,speechWavToMp3} from '../lib/planner-mp3';
function fixture(seconds=1){
 const rate=24000,count=rate*seconds,bytes=new Uint8Array(56+count*2),v=new DataView(bytes.buffer);
 const tag=(p:number,t:string)=>bytes.set([...t].map(x=>x.charCodeAt(0)),p);
 tag(0,'RIFF');v.setUint32(4,bytes.length-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);
 // Nonstandard header with a padded metadata chunk.
 tag(36,'JUNK');v.setUint32(40,3,true);tag(48,'data');v.setUint32(52,count*2,true);
 for(let i=0;i<count;i++)v.setInt16(56+i*2,Math.round(9000*Math.sin(i*2*Math.PI*440/rate)),true);
 return bytes;
}
test('parse PCM16 with intervening odd-sized metadata chunk',()=>{const pcm=readSpeechPcm(fixture());assert.equal(pcm.sampleRate,24000);assert.equal(pcm.samples.length,24000);assert.equal(pcm.duration,1);});
test('MP3 encoder creates real MPEG frames and reports completion',async()=>{
 const progress:number[]=[];const {mp3,duration}=await speechWavToMp3(fixture(),v=>progress.push(v));
 assert.equal(duration,1);assert.equal(mp3[0],255);assert.equal(mp3[1]&224,224);assert.ok(mp3.length>3000&&mp3.length<16000);assert.equal(progress.at(-1),1);assert.ok(progress.every((v,i)=>i===0||v>=progress[i-1]));
});
test('invalid or truncated WAV and cancelled encode are rejected',async()=>{
 assert.throws(()=>readSpeechPcm(new Uint8Array(100)),/WAV/);
 assert.throws(()=>readSpeechPcm(fixture().slice(0,-1)),/terpotong/);
 await assert.rejects(()=>speechWavToMp3(fixture(),()=>{},()=>true),/dibatalkan/);
});
