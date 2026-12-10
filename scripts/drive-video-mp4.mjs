import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const exec=promisify(execFile),limit=25*1024*1024;
const endpoint='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-drive-archive';
const audience='ootd-social-media-renditions-v1';
const sha=b=>createHash('sha256').update(b).digest('hex');
async function cmd(program,args,timeout=180000){
 try{return (await exec(program,args,{timeout,maxBuffer:1024*1024,windowsHide:true})).stdout;}
 catch(error){
  // FFmpeg only sees local paths. Redact those paths and URLs before logging.
  const diagnostic=String(error.stderr||error.message||'unknown')
   .replace(/https?:\/\/[^\s]+/g,'[url]')
   .replace(/\/[^\s'"]+/g,'[path]').slice(-1800);
  console.error(program+' failed ('+(error.killed?'timeout':error.code??'unknown')+'): '+diagnostic);
  throw Error(program+'_failed');
 }
}
const probe=async(path,format)=>JSON.parse(await cmd('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-f',format,'-count_frames','-show_streams','-show_format','-of','json',path],60000));
const video=p=>p.streams?.find(s=>s.codec_type==='video'&&s.disposition?.attached_pic!==1);
const audio=p=>p.streams?.filter(s=>s.codec_type==='audio')??[];
const num=x=>Number.isFinite(Number(x))?Number(x):null;
async function verify(output,source){
 const p=await probe(output,'mov'),v=video(p),original=video(source),a=audio(p);
 if(!v||v.codec_name!=='h264'||v.pix_fmt!=='yuv420p'||a.length!==audio(source).length||a.some(s=>s.codec_name!=='aac'))throw Error('output_codec');
 if(Math.abs(v.width-original.width)>1||Math.abs(v.height-original.height)>1)throw Error('output_dimensions');
 if(num(original.nb_read_frames)>0&&num(v.nb_read_frames)!==num(original.nb_read_frames))throw Error('output_frames');
 const d=num(source.format?.duration),o=num(p.format?.duration);
 if(!o||o<=0||d&&Math.abs(d-o)>0.5)throw Error('output_duration');
 const size=(await stat(output)).size;
 if(size<16||size>limit)throw Error('output_size');
 await cmd('ffmpeg',['-nostdin','-v','error','-xerror','-protocol_whitelist','file,pipe','-f','mov','-i',output,'-map','0:v:0','-map','0:a?','-f','null','-']);
 return await readFile(output);
}
async function convert(input,output){
 const source=await probe(input,'matroska'),v=video(source);
 if(!v||v.width<2||v.height<2||v.width>8192||v.height>8192)throw Error('source_video');
 // Keep duration, frame rate, aspect and all audio tracks; never crop or
 // insert artificial audio. Pad odd dimensions by at most one pixel.
 for(const crf of [19,23,27,30]){
  await cmd('ffmpeg',['-nostdin','-v','error','-xerror','-y','-threads','2','-filter_threads','1','-protocol_whitelist','file,pipe','-f','matroska','-i',input,'-map','0:v:0','-map','0:a?','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2,settb=AVTB,setpts=if(eq(N\\,0)\\,PTS\\,max(PTS\\,PREV_OUTPTS+1))','-fps_mode','passthrough','-enc_time_base','1:1000000','-bf','0','-c:v','libx264','-preset','medium','-crf',String(crf),'-pix_fmt','yuv420p','-threads','2','-af','aresample=async=1:first_pts=0','-c:a','aac','-b:a','160k','-movflags','+faststart','-map_metadata','-1','-map_chapters','-1',output]);
  if((await stat(output)).size<=limit)return await verify(output,source);
 }
 throw Error('output_size');
}
async function token(){
 const raw=process.env.ACTIONS_ID_TOKEN_REQUEST_URL,secret=process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
 if(!raw||!secret)throw Error('oidc_unavailable');
 const u=new URL(raw);u.searchParams.set('audience',audience);
 const r=await fetch(u,{headers:{Authorization:'Bearer '+secret},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('oidc_failed');
 const value=(await r.json()).value;if(typeof value!=='string')throw Error('oidc_failed');return value;
}
async function call(action,headers={},body){
 const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+await token(),'x-ootd-archive-action':action,...headers},body,redirect:'error',signal:AbortSignal.timeout(120000)});
 if(!r.ok)throw Error('archive_http_'+r.status);
 return r;
}
async function readSource(r){
 if(!r.body||Number(r.headers.get('content-length'))>limit)throw Error('source_size');
 const reader=r.body.getReader(),parts=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>limit){await reader.cancel();throw Error('source_size');}parts.push(Buffer.from(value));}}
 finally{reader.releaseLock();}
 if(n<16)throw Error('source_size');return Buffer.concat(parts,n);
}
// A bounded pilot encodes locally only; no product or archive write is made.
const webLimit=5*1024*1024;
async function legacyDerivative(input,output){
 const source=await probe(input,'mov'),v=video(source),duration=num(source.format?.duration),tracks=audio(source);
 if(!v||!duration||duration<1||duration>180||v.width<2||v.height<2||v.width>8192||v.height>8192||tracks.length>1)throw Error('legacy_source_profile');
 if(v.side_data_list?.some(s=>s.rotation)||v.tags?.rotate)throw Error('legacy_source_rotation');
 const audioRate=tracks.length?96000:0;
 const rate=Math.min(1500000,Math.floor((webLimit*0.90*8)/duration)-audioRate);
 if(rate<100000)throw Error('legacy_bitrate_budget');
 for(const factor of [1,0.82]){
  const bitrate=Math.floor(rate*factor);
  await cmd('ffmpeg',['-nostdin','-v','error','-xerror','-y','-threads','2','-filter_threads','1','-protocol_whitelist','file,pipe','-f','mov','-i',input,
   '-map','0:v:0','-map','0:a?','-vf',"scale='min(1080,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
   '-c:v','libx264','-preset','medium','-pix_fmt','yuv420p','-b:v',String(bitrate),'-maxrate',String(bitrate),'-bufsize',String(bitrate*2),'-threads','2','-c:a','aac','-b:a','96k','-movflags','+faststart','-map_metadata','-1','-map_chapters','-1',output],180000);
  const bytes=(await stat(output)).size;
  if(bytes<16||bytes>webLimit)continue;
  const p=await probe(output,'mov'),o=video(p),a=audio(p),d=num(p.format?.duration);
  const srcSar=String(v.sample_aspect_ratio??'1:1');
  if(!o||o.codec_name!=='h264'||o.pix_fmt!=='yuv420p'||a.length!==tracks.length||a.some(s=>s.codec_name!=='aac')||
     !d||Math.abs(d-duration)>0.5||!['1:1','N/A'].includes(srcSar)||Math.abs(o.width/o.height-v.width/v.height)>0.02||
     (num(v.nb_read_frames)>0&&num(o.nb_read_frames)!==num(v.nb_read_frames)))throw Error('legacy_output_profile');
  await cmd('ffmpeg',['-nostdin','-v','error','-xerror','-protocol_whitelist','file,pipe','-f','mov','-i',output,'-map','0:v:0','-map','0:a?','-f','null','-']);
  return bytes;
 }
 throw Error('legacy_output_size');
}
async function legacyDryRun(stage=false){
 const {jobs}=await (await call(stage?'legacy-stage-list':'legacy-list')).json();
 if(!Array.isArray(jobs)||jobs.length>1)throw Error('invalid_queue');
 if(!jobs.length){console.log('Legacy pilot: no candidate.');return;}
 const job=jobs[0];
 if(!/^asset:[a-f0-9-]{36}:video:[a-f0-9-]{36}$/.test(job.archive_key)||!/^[a-f0-9]{64}$/.test(job.sha256)||
    !Number.isSafeInteger(job.bytes)||job.bytes<16||job.bytes>limit||!Number.isSafeInteger(job.web_bytes)||job.web_bytes<=webLimit)throw Error('invalid_job');
 if(stage&&!/^[a-f0-9]{64}$/.test(job.snapshot??''))throw Error('invalid_job');
 const dir=await mkdtemp(join(tmpdir(),'ootd-legacy-pilot-'));
 try{
  const r=await call('legacy-read',{'x-ootd-archive-key':job.archive_key,'x-ootd-archive-sha':job.sha256});
  if(r.headers.get('content-type')!=='video/mp4')throw Error('source_mime');
  const bytes=await readSource(r);
  if(bytes.length!==job.bytes||sha(bytes)!==job.sha256)throw Error('source_checksum');
  const input=join(dir,'master.mp4'),output=join(dir,'derivative.mp4');
  await writeFile(input,bytes);
  const size=await legacyDerivative(input,output);
  if(stage){
   const candidate=await readFile(output);
   if(candidate.length!==size||size>webLimit)throw Error('legacy_output_size');
   const receipt=await (await call('legacy-stage',{'x-ootd-archive-key':job.archive_key,'x-ootd-archive-sha':job.sha256,'x-ootd-legacy-snapshot':job.snapshot,'x-ootd-legacy-sha':sha(candidate),'Content-Type':'video/mp4','Content-Length':String(candidate.length)},candidate)).json();
   if(receipt.staged!==true||receipt.web_unchanged!==true||receipt.backup_bytes!==job.web_bytes||receipt.candidate_bytes!==size)throw Error('legacy_stage_receipt');
   console.log('Legacy stage: rollback bytes='+receipt.backup_bytes+'; candidate bytes='+size+'; both verified; catalog unchanged.');
  }else console.log('Legacy pilot: one verified master; candidate bytes='+size+'; potential reduction bytes='+(job.web_bytes-size)+'; no writes.');
 }finally{await rm(dir,{recursive:true,force:true});}
}
async function legacySwitch(mode){
 if(!['promote','rollback'].includes(mode))throw Error('legacy_switch_invalid');
 const r=await (await call('legacy-'+mode)).json();
 if(r.changed!==true||r.mode!==mode||r.old_retained!==true||!Number.isSafeInteger(r.old_bytes)||r.old_bytes<=webLimit||!Number.isSafeInteger(r.new_bytes)||r.new_bytes<16||r.new_bytes>webLimit)throw Error('legacy_switch_receipt');
 console.log('Legacy '+mode+': verified old bytes='+r.old_bytes+'; new bytes='+r.new_bytes+'; old retained; atomic pointer switch confirmed.');
}
async function run(){
 const {jobs}=await (await call('list')).json();
 if(!Array.isArray(jobs)||jobs.length>20)throw Error('invalid_queue');
 let ready=0,failed=0;
 for(const job of jobs){
  const dir=await mkdtemp(join(tmpdir(),'ootd-drive-video-'));
  let stage='validate';
  try{
   if(!/^asset:[a-f0-9-]{36}:video:[a-f0-9-]{36}$/.test(job.archive_key)||!/^[a-f0-9]{64}$/.test(job.sha256))throw Error('invalid_job');
   const headers={'x-ootd-archive-key':job.archive_key,'x-ootd-archive-sha':job.sha256};
   stage='download';
   const r=await call('read',headers),source=await readSource(r),mime=r.headers.get('content-type');
   const input=join(dir,'source'),output=join(dir,'output.mp4');await writeFile(input,source);
   let bytes;
   if(mime==='video/webm'){
    if(sha(source)!==job.sha256||source.subarray(0,4).toString('hex')!=='1a45dfa3')throw Error('source_checksum');
    stage='convert';bytes=await convert(input,output);
   }else if(mime==='video/mp4'){
    // Recover an interrupted ledger commit without a second transcode.
    const p=await probe(input,'mov');bytes=await verify(input,p);
   }else throw Error('source_mime');
   stage='save';await call('write',{...headers,'Content-Type':'video/mp4','Content-Length':String(bytes.length)},bytes);ready++;
  }catch(e){failed++;console.log('Archive conversion deferred at '+stage+': '+(String(e?.message).match(/^(archive_http_\d+|source_[a-z]+|output_[a-z]+|invalid_job|ffmpeg_failed|ffprobe_failed)$/)?.[0]??'conversion_failed'));}
  finally{await rm(dir,{recursive:true,force:true});}
 }
 console.log('Drive MP4 archives converted: '+ready+'; deferred: '+failed);
 if(failed)process.exitCode=1;
}
async function selfTest(){
 const dir=await mkdtemp(join(tmpdir(),'ootd-drive-video-test-'));
 try{
  for(const [name,withAudio,live] of [['silent',false,false],['audio',true,false],['live',false,true]]){
   const input=join(dir,name+'.webm'),output=join(dir,name+'.mp4');
   await cmd('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=s=320x240:r=24',...(withAudio?['-f','lavfi','-i','sine=frequency=440:sample_rate=48000']:[]),'-t','2','-c:v','libvpx','-threads','2',...(withAudio?['-c:a','libopus']:['-an']),...(live?['-live','1']:[]),input]);
   const data=await convert(input,output);
   if(data.subarray(4,8).toString()!=='ftyp')throw Error('output_signature');
  }
  for(const audible of [false,true]){
   const input=join(dir,audible?'pilot-audio.mp4':'pilot-silent.mp4'),output=join(dir,audible?'pilot-audio-out.mp4':'pilot-silent-out.mp4');
   await cmd('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=s=320x240:r=24',...(audible?['-f','lavfi','-i','sine=frequency=440:sample_rate=48000']:[]),'-t','3','-c:v','libx264','-pix_fmt','yuv420p','-threads','2',...(audible?['-c:a','aac']:['-an']),input]);
   const bytes=await legacyDerivative(input,output);
   if(bytes>webLimit||bytes<16)throw Error('legacy_fixture_size');
  }
  console.log('Drive archive and legacy derivative self-tests passed.');
 }finally{await rm(dir,{recursive:true,force:true});}
}
try{if(process.argv.includes('--self-test'))await selfTest();else if(process.argv.includes('--legacy-promote'))await legacySwitch('promote');else if(process.argv.includes('--legacy-rollback'))await legacySwitch('rollback');else if(process.argv.includes('--legacy-stage'))await legacyDryRun(true);else if(process.argv.includes('--legacy-dry-run'))await legacyDryRun();else await run();}catch(e){console.error('Drive archive converter stopped: '+(String(e?.message).match(/^(legacy_[a-z_]+|archive_http_[0-9]+|source_[a-z]+|invalid_queue|invalid_job|ffmpeg_failed|ffprobe_failed)$/)?.[0]??'conversion_failed'));process.exitCode=1;}
