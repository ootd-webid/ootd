import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const exec=promisify(execFile);
const endpoint='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-social-media';
const sourceOrigin='https://iwpnvfoyjxhgaiegnaza.supabase.co';
const audience='ootd-social-media-renditions-v1';
const maxSource=25*1024*1024,maxOutput=12*1024*1024;
const problem=code=>new Error(code);
const safeCode=e=>['duration_invalid','source_invalid','media_limit','unsupported_source','output_invalid','source_unavailable','conversion_failed','upload_failed'].includes(e?.message)?e.message:'conversion_failed';
async function command(program,args,timeout=120000){
 try{return (await exec(program,args,{timeout,maxBuffer:1024*1024,windowsHide:true})).stdout;}
 catch{throw problem('conversion_failed');}
}
async function probe(path,format){
 try{return JSON.parse(await command('ffprobe',['-v','error','-protocol_whitelist','file,pipe',...(format?['-f',format]:[]),'-show_streams','-show_format','-of','json',path],15000));}
 catch{throw problem('source_invalid');}
}
// Browser MediaRecorder often writes live WebM without a container duration.
// Measure actual video packet timestamps when duration metadata is missing.
// Limit the scan to 91 seconds and keep the same accepted duration range.
async function videoDuration(path,format,source,v){
 const reported=Number(source.format?.duration??v.duration);
 if(Number.isFinite(reported)&&reported>0)return reported;
 const raw=await command('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-f',format,
  '-select_streams','v:0','-read_intervals','%+91','-show_packets','-show_entries','packet=pts_time,dts_time,duration_time','-of','json',path],30000);
 let data;try{data=JSON.parse(raw);}catch{throw problem('duration_invalid');}
 let first=Infinity,last=-Infinity,end=-Infinity;
 const rate=String(v.avg_frame_rate??v.r_frame_rate??'').split('/').map(Number);
 const step=rate.length===2&&rate[0]>0&&rate[1]>0?rate[1]/rate[0]:1/30;
 for(const p of data.packets??[]){
  const pts=Number(p.pts_time??p.dts_time),d=Number(p.duration_time);
  if(!Number.isFinite(pts))continue;
  first=Math.min(first,pts);last=Math.max(last,pts);end=Math.max(end,pts+(Number.isFinite(d)&&d>0?d:step));
 }
 if(!Number.isFinite(first)||!Number.isFinite(last)||!Number.isFinite(end))throw problem('duration_invalid');
 // Round away sub-millisecond container precision differences.
 return Math.round((end-first)*1000)/1000;
}
const geometry=(w,h)=>"scale="+w+":"+h+":force_original_aspect_ratio=decrease:force_divisible_by=2,pad="+w+":"+h+":(ow-iw)/2:(oh-ih)/2:color=0xF2F0ED,setsar=1";
// Walk MP4 box boundaries rather than searching arbitrary encoded bytes.
function verifyMp4Layout(bytes){
 let moov=-1,mdat=-1,edits=false;
 function scan(start,end,depth){
  for(let i=start;i+8<=end;){
   const size=bytes.readUInt32BE(i),type=bytes.toString('ascii',i+4,i+8);
   let n=size,h=8;
   if(size===1){if(i+16>end)throw problem('output_invalid');n=Number(bytes.readBigUInt64BE(i+8));h=16;}
   if(size===0)n=end-i;
   if(!Number.isSafeInteger(n)||n<h||i+n>end)throw problem('output_invalid');
   if(depth===0&&type==='moov')moov=i;
   if(depth===0&&type==='mdat'&&mdat<0)mdat=i;
   if(type==='edts'||type==='elst')edits=true;
   if(type==='moov'||type==='trak')scan(i+h,i+n,depth+1);
   i+=n;
  }
 }
 scan(0,bytes.length,0);
 if(moov<0||mdat<0||moov>mdat||edits)throw problem('output_invalid');
}
// Reuse an already conforming stream only under a conservative profile. Remux
// rather than copy bytes so source container metadata is removed as before.
function canRemuxReel(source,video,duration,size){
 const streams=source.streams??[],audio=streams.find(s=>s.codec_type==='audio');
 const ratio=String(video.avg_frame_rate??'').split('/').map(Number);
 const fps=ratio[0]/ratio[1],bitrate=Number(video.bit_rate),audioRate=Number(audio?.bit_rate);
 const limit=Math.min(1400000,Math.max(350000,(Math.floor((3*1024*1024*8)/duration/1000)-128)*1000));
 return Number.isFinite(duration)&&duration>=3&&duration<=90&&size>12&&size<=3*1024*1024&&
  streams.length===2&&video.codec_name==='h264'&&video.profile==='High'&&video.width===1080&&video.height===1920&&
  video.pix_fmt==='yuv420p'&&video.sample_aspect_ratio==='1:1'&&video.r_frame_rate==='30/1'&&
  Number.isFinite(fps)&&Math.abs(fps-30)<=0.5&&video.has_b_frames===0&&
  Number.isFinite(bitrate)&&bitrate>0&&bitrate<=limit&&
  !video.side_data_list?.length&&!video.tags?.rotate&&audio?.codec_name==='aac'&&audio.profile==='LC'&&
  Number(audio.sample_rate)===48000&&audio.channels===2&&Number.isFinite(audioRate)&&audioRate>0&&audioRate<=128000;
}
async function verifyRendition(output,purpose,inputDuration){
 const out=await probe(output),ov=out.streams?.find(s=>s.codec_type==='video'),oa=out.streams?.find(s=>s.codec_type==='audio');
 const size=(await stat(output)).size;
 if(size<12||size>maxOutput)throw problem('media_limit');
 if(purpose==='feed'){
  if(ov?.codec_name!=='mjpeg'||ov.width!==1080||ov.height!==1350)throw problem('output_invalid');
 }else{
  verifyMp4Layout(await readFile(output));
  const duration=Number(out.format?.duration);
  const [frameNumerator,frameDenominator]=String(ov?.avg_frame_rate??'').split('/').map(Number);
  const averageFps=frameNumerator/frameDenominator;
  if(purpose==='threads_video'&&(ov?.profile!=='High'||ov?.has_b_frames!==0||oa?.profile!=='LC'||Number(oa?.sample_rate)!==48000||oa?.channels!==2||!Number.isFinite(Number(oa?.bit_rate))||Number(oa.bit_rate)>160000))throw problem('output_invalid');
  if(ov?.codec_name!=='h264'||ov.width!==1080||ov.height!==1920||ov.pix_fmt!=='yuv420p'||ov.r_frame_rate!=='30/1'||!Number.isFinite(averageFps)||Math.abs(averageFps-30)>0.5||oa?.codec_name!=='aac'||!Number.isFinite(duration)||Math.abs(duration-inputDuration)>0.5)throw problem('output_invalid');
 }
 return size;
}
async function convert(input,output,purpose,onReuse=()=>{}){
 const b=await readFile(input);
 const format=b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP'?'webp_pipe':
  b[0]===255&&b[1]===216?'jpeg_pipe':b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png_pipe':
  b.subarray(0,4).equals(Buffer.from([26,69,223,163]))?'matroska':b.subarray(4,8).toString()==='ftyp'?'mov':null;
 if(!format||(purpose==='feed'?!['webp_pipe','jpeg_pipe','png_pipe'].includes(format):!['matroska','mov'].includes(format)))throw problem('unsupported_source');
 const source=await probe(input,format),v=source.streams?.find(s=>s.codec_type==='video'&&s.disposition?.attached_pic!==1);
 if(!v||v.width<2||v.height<2||v.width>8192||v.height>8192)throw problem('source_invalid');
 let inputDuration=0;
 const common=['-nostdin','-v','error','-y','-threads','2','-filter_threads','1','-protocol_whitelist','file,pipe','-f',format,'-i',input];
 if(purpose==='feed'){
  if(!['webp','mjpeg','png'].includes(v.codec_name))throw problem('unsupported_source');
  await command('ffmpeg',[...common,'-map','0:v:0','-frames:v','1','-vf',geometry(1080,1350),'-q:v','2','-pix_fmt','yuvj420p','-an','-map_metadata','-1',output]);
 }else if(purpose==='reels'||purpose==='threads_video'){
  const duration=await videoDuration(input,format,source,v);
  inputDuration=duration;
  if(!Number.isFinite(duration)||duration<3||duration>90)throw problem('duration_invalid');
  if(purpose==='reels'&&format==='mov'&&canRemuxReel(source,v,duration,b.length)){
   try{
    verifyMp4Layout(b);
    await command('ffmpeg',[...common,'-map','0:v:0','-map','0:a:0','-c','copy','-movflags','+faststart','-use_editlist','0','-avoid_negative_ts','make_zero','-map_metadata','-1','-map_chapters','-1',output],30000);
    const size=await verifyRendition(output,purpose,duration);
    // Do not return a stream-copy rendition that exceeds the reuse budget.
    if(size<=3*1024*1024){console.log('Compatible Reel streams reused.');onReuse();return size;}
   }catch{/* Any uncertainty falls through to the existing normalized encoder. */}
  }
  const audio=source.streams.some(s=>s.codec_type==='audio');
  const audioKbps=128;
  // Reserve headroom for AAC, MP4 headers and encoder variability under 12 MiB.
  const kbps=Math.min(8000,Math.floor(10*1024*1024*8/duration/1000)-audioKbps);
  const args=[...common,...(!audio?['-f','lavfi','-i','anullsrc=channel_layout=stereo:sample_rate=48000']:[]),
   '-map','0:v:0','-map',audio?'0:a:0':'1:a:0','-t',String(duration),'-vf',geometry(1080,1920)+',fps=30',
   '-c:v','libx264','-preset','fast','-profile:v','high','-pix_fmt','yuv420p','-bf','0','-g','60','-flags','+cgop','-b:v',kbps+'k','-maxrate',kbps+'k','-bufsize',2*kbps+'k','-threads','2',
   '-c:a','aac','-b:a',audioKbps+'k','-ar','48000','-ac','2','-movflags','+faststart','-use_editlist','0','-avoid_negative_ts','make_zero','-map_metadata','-1','-map_chapters','-1',output];
  await command('ffmpeg',args,180000);
 }else throw problem('unsupported_source');
 return verifyRendition(output,purpose,inputDuration);
}
async function token(){
 const raw=process.env.ACTIONS_ID_TOKEN_REQUEST_URL,requestToken=process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
 if(!raw||!requestToken)throw problem('oidc_unavailable');
 const u=new URL(raw);u.searchParams.set('audience',audience);
 const r=await fetch(u,{headers:{Authorization:'Bearer '+requestToken},signal:AbortSignal.timeout(10000),redirect:'error'});
 if(!r.ok)throw problem('oidc_failed');
 const value=(await r.json()).value;
 if(typeof value!=='string')throw problem('oidc_failed');
 return value;
}
const archiveEndpoint=endpoint.replace(/ootd-social-media$/, 'ootd-drive-archive');
async function driveRequest(action,headers={}){
 const auth=await token();
 const response=await fetch(archiveEndpoint,{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(100000),
  headers:{Authorization:'Bearer '+auth,'x-ootd-archive-action':action,...headers}
 });
 if(!response.ok)throw problem('source_unavailable');
 return response;
}

async function originalMedia(headers){
 const response=await driveRequest('social-master',headers);
 if(response.status===204)return null;
 const size=Number(response.headers.get('x-ootd-bytes'));
 const hash=response.headers.get('x-ootd-sha256');
 if(!Number.isSafeInteger(size)||size<1||size>maxSource)throw problem('media_limit');
 const bytes=Buffer.from(await response.arrayBuffer());
 if(bytes.length!==size||createHash('sha256').update(bytes).digest('hex')!==hash)
  throw problem('source_invalid');
 return bytes;
}

async function archiveRun(){
 const deadline=Date.now()+150000;
 for(let batch=0;batch<10&&Date.now()<deadline;batch++){
  const response=await driveRequest('social-archive');
  const result=await response.json();
  console.log('Drive verified: '+result.saved+'; deferred: '+result.failed);
  if(result.failed)throw problem('archive_deferred');
  if(!result.pending)break;
 }
}

async function call(action,headers={},body){
 const t=await token();
 const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+t,'x-ootd-media-action':action,...headers},body,redirect:'error',signal:AbortSignal.timeout(['journal-claim','journal-refresh-claim'].includes(action)?145000:60000)});
 if(!r.ok)throw problem(action==='upload'?'upload_failed':'worker_http_'+r.status);
 return await r.json();
}
async function getSource(raw){
 const u=new URL(raw);
 if(u.origin!==sourceOrigin||!u.pathname.startsWith('/storage/v1/object/sign/')||u.username||u.password)throw problem('source_invalid');
 const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!r.ok||!r.body)throw problem('source_unavailable');
 const declared=Number(r.headers.get('content-length'));
 if(declared>maxSource)throw problem('media_limit');
 const reader=r.body.getReader(),parts=[];let total=0;
 try{while(true){const p=await reader.read();if(p.done)break;total+=p.value.length;if(total>maxSource){await reader.cancel();throw problem('media_limit');}parts.push(Buffer.from(p.value));}}finally{reader.releaseLock();}
 if(total<12)throw problem('source_invalid');
 return Buffer.concat(parts,total);
}
// The artwork uses local fonts and FFmpeg only. No generated-image provider or remote font fetch.
export function editorialLines(body){
 const normalized=String(body).replace(/\s+/g,' ').replace(/[^\p{L}\p{N}\p{P}\p{Zs}]/gu,'').trim();
 const first=normalized.match(/^.{35,180}?[.!?](?:\s|$)/u)?.[0]?.trim()??normalized;
 const words=first.split(' '),lines=[];let line='';
 for(const word of words){if((line+' '+word).trim().length>25&&line){lines.push(line);line='';if(lines.length===7)break;}line+=(line?' ':'')+word.slice(0,25);}
 if(line&&lines.length<7)lines.push(line);
 if(lines.join(' ').length<first.length)lines[lines.length-1]=lines[lines.length-1].slice(0,24).replace(/[,.!?;:]$/,'')+'…';
 return lines.join('\n');
}
async function renderEditorial(dir,output,body,style){
 const text=editorialLines(body);if(!text.trim())throw problem('source_invalid');
 const palette={education:['F0E6D9','403131','81554B','FASHION TIPS'],conversation:['E7E9DE','34433A','62745F','DAILY TALK'],interaction:['EAD7DB','51323F','955A71','STYLE TALK'],inspiration:['673B4B','FAEFE6','E4BDB6','STYLE NOTES']}[style]??['F0E6D9','403131','81554B','STYLE NOTES'];
 const [bg,ink,accent,label]=palette;
 const quote=join(dir,'quote.txt');await writeFile(quote,text);
 const serif='/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',sans='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
 const filters=[
  'drawbox=x=88:y=88:w=904:h=1174:color=0x'+accent+'@0.6:t=2',
  'drawtext=fontfile='+sans+':text=OOTD  /  '+label+':fontsize=29:fontcolor=0x'+accent+':x=126:y=145:expansion=none',
  'drawbox=x=126:y=222:w=112:h=4:color=0x'+accent+':t=fill',
  'drawtext=fontfile='+serif+':textfile='+quote+':fontsize=48:line_spacing=24:fontcolor=0x'+ink+':x=126:y=(h-th)/2:expansion=none',
  'drawtext=fontfile='+sans+':text=ootd.web.id:fontsize=28:fontcolor=0x'+accent+':x=126:y=1170:expansion=none'];
 await command('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','color=c=0x'+bg+':s=1080x1350','-vf',filters.join(','),'-frames:v','1','-q:v','3','-pix_fmt','yuvj420p',output]);
 const p=await probe(output),v=p.streams?.[0];if(v?.codec_name!=='mjpeg'||v.width!==1080||v.height!==1350||(await stat(output)).size>2*1024*1024)throw problem('output_invalid');
}
// A failed artwork must not block unrelated jobs. The database lease expires
// naturally; do not resubmit a claimed asset or bypass the attempt cap.
async function editorialBatch(claim,process,report=()=>{}){
 let ready=0,deferred=0;
 for(let i=0;i<8;i++){
  const job=await claim();if(!job)break;
  try{await process(job);ready++;}catch(e){deferred++;report(safeCode(e));}
 }
 return {ready,deferred};
}
async function editorialRun(){
 const result=await editorialBatch(async()=>{const {job}=await call('editorial-claim');return job;},async job=>{
  const dir=await mkdtemp(join(tmpdir(),'ootd-editorial-'));
  try{const out=join(dir,'editorial.jpg');await renderEditorial(dir,out,job.caption,job.style);const bytes=await readFile(out);
   await call('editorial-upload',{'x-ootd-media-job':job.id,'x-ootd-media-lease':job.lease,'Content-Type':'image/jpeg','Content-Length':String(bytes.length)},bytes);
  }finally{await rm(dir,{recursive:true,force:true});}
 },code=>console.log('Editorial artwork deferred: '+code));
 console.log('Editorial artwork ready: '+result.ready+'; deferred: '+result.deferred);
 return result;
}
async function convertJournal(input,output,mime){
 const b=await readFile(input);
 const wav=b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WAVE';
 if(!wav&&!/^audio\/(L16|pcm)(;|$)/i.test(mime))throw problem('source_invalid');
 if(!wav&&(!/rate=24000/i.test(mime)||b.length%2))throw problem('source_invalid');
 await command('ffmpeg',['-nostdin','-v','error','-y','-threads','2','-protocol_whitelist','file,pipe',...(wav?['-f','wav']:['-f','s16le','-ar','24000','-ac','1']),'-i',input,'-map','0:a:0','-vn','-ac','1','-ar','24000','-c:a','libmp3lame','-b:a','64k','-map_metadata','-1',output]);
 const p=await probe(output),stream=p.streams?.[0],duration=Number(p.format?.duration),size=(await stat(output)).size;
 if(stream?.codec_name!=='mp3'||stream.channels!==1||!Number.isFinite(duration)||duration<1||duration>900||size>8000000)throw problem('output_invalid');
 return Math.round(duration);
}
async function journalRun(refresh=false){
 let ready=0,deferred=0;
 const prefix=refresh?'journal-refresh-':'journal-';
 for(let i=0;i<(refresh?2:4);i++){
  const {job}=await call(prefix+'claim');if(!job)break;
  const headers={'x-ootd-media-job':job.id,'x-ootd-media-lease':job.lease};
  const dir=await mkdtemp(join(tmpdir(),'ootd-journal-'));
  try{
   const input=join(dir,'source'),output=join(dir,'narration.mp3');
   await writeFile(input,Buffer.from(job.audio,'base64'));
   const seconds=await convertJournal(input,output,job.mime),bytes=await readFile(output);
   await call(prefix+'upload',{...headers,'x-ootd-audio-duration':String(seconds),'Content-Type':'audio/mpeg','Content-Length':String(bytes.length)},bytes);
   ready++;console.log('Journal narration ready.');
  }catch{deferred++;try{await call(prefix+'fail',headers);}catch{}console.log('Journal narration deferred.');}
  finally{await rm(dir,{recursive:true,force:true});}
 }
 return {ready,deferred};
}
async function refreshEditorialRun(){
 let ready=0,deferred=0;
 for(let i=0;i<12;i++){
  const {job}=await call('refresh-editorial-claim');if(!job)break;
  const headers={'x-ootd-media-job':job.id,'x-ootd-media-lease':job.lease};
  const dir=await mkdtemp(join(tmpdir(),'ootd-refresh-editorial-'));
  try{
   if(job.photo){
    const path=join(dir,'editorial.jpg');
    await renderEditorial(dir,path,job.caption,job.style);
    const bytes=await readFile(path);
    await call('refresh-editorial-upload',{...headers,'x-ootd-refresh-asset':'editorial','Content-Type':'image/jpeg','Content-Length':String(bytes.length)},bytes);
   }
   await call('refresh-editorial-finish',headers);ready++;console.log('Replacement editorial draft ready.');
  }catch{deferred++;try{await call('refresh-editorial-fail',headers);}catch{}console.log('Replacement artwork deferred; original retained.');}
  finally{await rm(dir,{recursive:true,force:true});}
 }
 return {ready,deferred};
}
async function selfTest(){
 if(selectLane([])!=='all'||selectLane(['--lane=media'])!=='media'||selectLane(['--lane=journal'])!=='journal')throw problem('lane_selection_regression');
 for(const args of [['--lane=invalid'],['--lane=media','--lane=journal']]){
  let rejected=false;try{selectLane(args);}catch{rejected=true;}if(!rejected)throw problem('lane_validation_regression');
 }
 const stageOrder=[];
 const failures=await runStages([
  ['fixture failure',async()=>{stageOrder.push(1);throw Error('synthetic');}],
  ['fixture deferred',async()=>{stageOrder.push(2);return {deferred:1};}],
  ['fixture success',async()=>{stageOrder.push(3);return {deferred:0};}]
 ]);
 if(failures!==2||stageOrder.join(',')!=='1,2,3')throw problem('stage_isolation_regression');
 let next=0;const seen=[];
 const batch=await editorialBatch(async()=>next<3?++next:null,async job=>{seen.push(job);if(job===1)throw problem('conversion_failed');});
 if(batch.ready!==2||batch.deferred!==1||seen.join(',')!=='1,2,3')throw problem('editorial_batch_regression');
 const dir=await mkdtemp(join(tmpdir(),'ootd-media-test-'));
 try{
  const webp=join(dir,'photo.webp'),jpg=join(dir,'out.jpg'),webm=join(dir,'video.webm'),mp4=join(dir,'out.mp4'),live=join(dir,'live.webm'),liveMp4=join(dir,'live.mp4');
  await command('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','color=c=blue:s=320x240','-frames:v','1','-c:v','libwebp',webp]);
  await convert(webp,jpg,'feed');
  await command('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=s=320x240:r=24','-t','4','-c:v','libvpx','-threads','2','-an',webm]);
  await convert(webm,mp4,'reels');
  // A high-motion transcode can exceed its target average bitrate. It is
  // intentionally not guaranteed eligible for reuse; use a controlled fixture.
  const eligible=join(dir,'eligible.mp4');
  await command('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','color=c=blue:s=1080x1920:r=30','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','4','-vf','setsar=1','-c:v','libx264','-profile:v','high','-pix_fmt','yuv420p','-bf','0','-g','60','-flags','+cgop','-b:v','350k','-maxrate','350k','-bufsize','700k','-threads','2','-c:a','aac','-profile:a','aac_low','-b:a','96k','-ac','2','-ar','48000','-movflags','+faststart','-use_editlist','0','-avoid_negative_ts','make_zero','-map_metadata','-1','-map_chapters','-1',eligible]);
  const compatible=await probe(eligible,'mov'),video=compatible.streams.find(s=>s.codec_type==='video'),seconds=Number(compatible.format.duration);
  const compatibleBytes=await readFile(eligible);
  if(!canRemuxReel(compatible,video,seconds,compatibleBytes.length))throw problem('compatible_reel_fixture_regression');
  const remux=join(dir,'remux.mp4');
  let reused=false;
  await convert(eligible,remux,'reels',()=>{reused=true;});
  if(!reused)throw problem('compatible_reel_remux_regression');
  await verifyRendition(remux,'reels',seconds);
  for(const altered of [{width:720},{has_b_frames:2},{pix_fmt:'yuv444p'},{side_data_list:[{rotation:90}]}]){
   if(canRemuxReel(compatible,{...video,...altered},seconds,compatibleBytes.length))throw problem('unsafe_reuse_regression');
  }
  if(canRemuxReel(compatible,video,seconds,4*1024*1024)||canRemuxReel(compatible,video,91,compatibleBytes.length))throw problem('reuse_budget_regression');
  await convert(webm,join(dir,'threads.mp4'),'threads_video');
  const audible=join(dir,'audible.mp4');
  await command('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=s=320x240:r=24','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','4','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',audible]);
  await convert(audible,join(dir,'threads-audio.mp4'),'threads_video');
  await command('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=s=320x240:r=24','-t','4','-c:v','libvpx','-threads','2','-an','-live','1',live]);
  const liveProbe=await probe(live,'matroska');
  if(Number.isFinite(Number(liveProbe.format?.duration)))throw problem('live_webm_fixture_has_duration');
  await convert(live,liveMp4,'reels');
  await renderEditorial(dir,join(dir,'editorial.jpg'),'Tampilan elegan tidak harus berlebihan. Mulai dari satu warna dasar dan detail yang serasi.','inspiration');
  const wave=join(dir,'narration.wav'),mp3=join(dir,'narration.mp3');
  await command('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','sine=frequency=440:sample_rate=24000','-t','2','-ac','1',wave]);
  if(await convertJournal(wave,mp3,'audio/wav')!==2)throw problem('output_invalid');
  console.log('FFmpeg rendition self-test passed.');
 }finally{await rm(dir,{recursive:true,force:true});}
}
async function auditThreadsVideo(){
 const {files}=await call('threads-video-audit');
 if(!Array.isArray(files)||files.length>2)throw problem('source_invalid');
 const dir=await mkdtemp(join(tmpdir(),'ootd-threads-audit-'));
 try{for(const file of files){
  if(!['reels','threads_video'].includes(file.profile))throw problem('source_invalid');
  const input=join(dir,file.profile+'.mp4');await writeFile(input,await getSource(file.url));
  const p=await probe(input,'mov'),v=p.streams?.find(s=>s.codec_type==='video'),a=p.streams?.find(s=>s.codec_type==='audio');
  verifyMp4Layout(await readFile(input));
  const fields={profile:file.profile,bytes:(await stat(input)).size,duration:Number(p.format?.duration),width:Number(v?.width),height:Number(v?.height),fps:Number(v?.avg_frame_rate?.split('/')[0])/Number(v?.avg_frame_rate?.split('/')[1]),h264:v?.codec_name==='h264',high:v?.profile==='High',yuv420p:v?.pix_fmt==='yuv420p',b_frames:Number(v?.has_b_frames),aac:a?.codec_name==='aac',aac_lc:a?.profile==='LC',audio_bitrate:Number(a?.bit_rate),audio_rate:Number(a?.sample_rate),channels:Number(a?.channels),faststart_no_editlist:true};
  console.log('Threads video audit: '+JSON.stringify(fields));
 }}finally{await rm(dir,{recursive:true,force:true});}
}
// Run every independent stage even if a previous stage fails. Never repeat a
// claimed operation in-process: database leases own retries and attempt limits.
async function runStages(stages){
 let failed=0;
 for(const [name,task] of stages){
  try{const result=await task();if(result?.deferred>0)failed++;}
  catch{failed++;console.log(name+' deferred.');}
 }
 return failed;
}
async function renditionRun(){
 // Photos are small and fast; drain a bounded larger batch without increasing polling.
 // Check the deadline BEFORE taking a lease; preserve the original video count ceiling.
 let ready=0,failed=0,videos=0;const started=Date.now();
 for(let i=0;i<24&&videos<8&&Date.now()-started<6*60*1000;i++){
  const {job}=await call('claim');
  if(!job)break;
  if(job.purpose!=='feed')videos++;
  const headers={'x-ootd-media-job':job.id,'x-ootd-media-lease':job.lease};
  const dir=await mkdtemp(join(tmpdir(),'ootd-social-'));
  try{
   const input=join(dir,'source'),output=join(dir,job.purpose==='feed'?'output.jpg':'output.mp4');
   const master=await originalMedia(headers).catch(()=>null);
   if(master)await writeFile(input,master);
   try{
    if(!master)throw problem('source_unavailable');
    await convert(input,output,job.purpose);
    console.log('Verified Drive master used.');
   }catch{
    console.log('Using catalog fallback.');
    await writeFile(input,await getSource(job.url));
    await convert(input,output,job.purpose);
   }
   const data=await readFile(output);
   await call('upload',{...headers,'Content-Type':job.purpose==='feed'?'image/jpeg':'video/mp4','Content-Length':String(data.length)},data);
   ready++;
  }catch(e){
   failed++;
   try{await call('fail',{...headers,'x-ootd-media-error':safeCode(e)});}catch{/* lease expiration is recoverable */}
   console.log('Conversion deferred: '+safeCode(e));
  }finally{await rm(dir,{recursive:true,force:true});}
 }
 console.log('Renditions ready: '+ready+'; deferred: '+failed);
 return {ready,deferred:failed};
}
async function cleanupRun(){
 const {removed}=await call('cleanup');console.log('Expired social cache files removed: '+removed);
}
function selectLane(args){
 const lanes=args.filter(arg=>arg.startsWith('--lane='));
 if(lanes.length>1||lanes.length===1&&!['--lane=media','--lane=journal'].includes(lanes[0]))throw problem('invalid_lane');
 return lanes.length?lanes[0].slice(7):'all';
}
async function run(){
 const lane=selectLane(process.argv.slice(2));
 let failed=0;
 if(lane!=='journal')failed+=await runStages([
  ['Drive archive',archiveRun],['Cache cleanup',cleanupRun],['Social renditions',renditionRun],['Editorial artwork',editorialRun],['Replacement editorial',refreshEditorialRun]
 ]);
 if(lane!=='media')failed+=await runStages([
  ['Journal narration',()=>journalRun()],['Replacement narration',()=>journalRun(true)]
 ]);
 if(failed){console.error('Media stages deferred: '+failed);process.exitCode=1;}
}
async function checkRecovery(){
 // A failed probe must never suppress a recovery run.
 try{
  const result=await call('recovery-needed');
  console.log('needed='+(result.needed!==false));
 }catch{
  console.log('needed=true');
 }
}
try{
 if(process.argv.includes('--self-test'))await selfTest();
 else if(process.argv.includes('--check-recovery'))await checkRecovery();
 else await run();
}
catch(e){if(process.argv.includes('--self-test')&&/^[a-z_]+_regression$/.test(String(e?.message)))console.error('Synthetic media assertion: '+e.message);console.error('Media worker stopped: '+(String(e?.message).match(/^(oidc_[a-z]+|worker_http_[0-9]+|invalid_lane)$/)?.[0]??safeCode(e)));process.exitCode=1;}
