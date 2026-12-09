import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const exec=promisify(execFile),origin='https://iwpnvfoyjxhgaiegnaza.supabase.co',endpoint=origin+'/functions/v1/ootd-social-media',max=2*1024*1024,videoMax=12*1024*1024;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
async function command(program,args){return (await exec(program,args,{timeout:180000,maxBuffer:1024*1024,windowsHide:true})).stdout;}
async function verify(path,w,h){const info=JSON.parse(await command('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-f','mjpeg','-show_streams','-of','json',path])),v=info.streams?.[0];if(v?.codec_name!=='mjpeg'||v.width!==w||v.height!==h||(await stat(path)).size>max)throw Error('story_geometry_invalid');}
export async function renderStoryPhoto(input,output){
 await verify(input,1080,1350);
 // Preserve the exact editorial artwork and add safe vertical margins rather than cropping text.
 await command('ffmpeg',['-nostdin','-v','error','-y','-protocol_whitelist','file,pipe','-f','mjpeg','-i',input,'-vf','pad=1080:1920:0:285:color=0xF0E6D9','-frames:v','1','-q:v','3','-pix_fmt','yuvj420p',output]);
 await verify(output,1080,1920);
}
// Render the exact narrative, not an AI rewrite. Conservative glyph-weight wrapping
// avoids clipping long words; FFmpeg expansion=none prevents interpreting caption text.
function wrapCaption(caption){
 if(typeof caption!=='string'||[...caption].length<60||[...caption].length>600||/https?:\/\/|www\.|#/i.test(caption))throw Error('story_text_invalid');
 const weight=c=>/[MW@%&\p{Extended_Pictographic}]/u.test(c)?1:/[ilI1.,'!:;| ]/.test(c)?.38:.68;
 const width=s=>[...s].reduce((n,c)=>n+weight(c),0);
 const lines=[];let line='';
 for(const word of caption.trim().split(/\s+/u)){
  if(width(word)>20){
   if(line){lines.push(line);line='';}
   for(const ch of word){if(width(line+ch)>20){lines.push(line);line='';}line+=ch;}
  }else{
   const next=line?line+' '+word:word;
   if(width(next)>20){lines.push(line);line=word;}else line=next;
  }
 }
 if(line)lines.push(line);
 if(!lines.length||lines.length>32)throw Error('story_text_overflow');
 return lines;
}
export async function renderStoryText(caption,dir,output){
 const lines=wrapCaption(caption);
 const font=Math.min(46,Math.floor(1160/(lines.length*1.33)));
 if(font<27)throw Error('story_text_overflow');
 // Fixed temporary filenames and literal expansion; never splice caption into filter syntax.
 const textFile=join(dir,'caption.txt');await writeFile(textFile,lines.join('\n'),'utf8');
 const regular='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',bold='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
 const filter=[
  "drawbox=x=96:y=366:w=888:h=3:color=0x958574:t=fill",
  "drawtext=fontfile="+bold+":text=OOTD:fontsize=60:fontcolor=0x252421:x=(w-tw)/2:y=226",
  "drawtext=fontfile="+regular+":text=Wear Your Values:fontsize=30:fontcolor=0x625C52:x=(w-tw)/2:y=304",
  "drawtext=fontfile="+regular+":textfile="+textFile+":expansion=none:fontsize="+font+":fontcolor=0x252421:line_spacing="+Math.ceil(font*.32)+":x=104:y=(h-th)/2",
  "drawtext=fontfile="+regular+":text=ootd.web.id:fontsize=29:fontcolor=0x625C52:x=(w-tw)/2:y=1660"
 ].join(',');
 await command('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','color=c=0xF0E6D9:s=1080x1920','-vf',filter,'-frames:v','1','-q:v','3','-pix_fmt','yuvj420p',output]);
 await verify(output,1080,1920);
}
async function verifyVideo(path){
 const info=JSON.parse(await command('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-f','mov','-show_streams','-show_format','-of','json',path]));
 const v=info.streams?.find(s=>s.codec_type==='video'),a=info.streams?.find(s=>s.codec_type==='audio'),duration=Number(info.format?.duration);
 if(v?.codec_name!=='h264'||v.width!==720||v.height!==1280||v.pix_fmt!=='yuv420p'||v.r_frame_rate!=='30/1'||a?.codec_name!=='aac'||!Number.isFinite(duration)||duration<2.9||duration>59.5||(await stat(path)).size>videoMax)throw Error('story_video_invalid');
}
async function renderVideo(input,output){
 // The existing converter produces a 720×1280 H.264/AAC rendition. Preserve its audio
 // and use a separately rendered, disclosed preview of at most 59 seconds.
 await command('ffmpeg',['-nostdin','-v','error','-y','-threads','2','-filter_threads','1','-protocol_whitelist','file,pipe','-f','mov','-i',input,'-t','59','-map','0:v:0','-map','0:a:0','-vf',"scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:color=black,fps=30,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='Konten afiliasi  |  @ootd.web.id':fontsize=25:fontcolor=white:box=1:boxcolor=black@0.8:boxborderw=12:x=(w-tw)/2:y=150",'-c:v','libx264','-profile:v','high','-preset','fast','-pix_fmt','yuv420p','-bf','0','-g','60','-b:v','1100k','-maxrate','1400k','-bufsize','2800k','-c:a','aac','-b:a','96k','-ar','48000','-ac','2','-movflags','+faststart','-map_metadata','-1','-map_chapters','-1',output]);
 await verifyVideo(output);
}
async function token(){const u=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL??'');u.searchParams.set('audience','ootd-social-media-renditions-v1');const r=await fetch(u,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(10000),redirect:'error'});if(!r.ok)throw Error('story_oidc_failed');const v=(await r.json()).value;if(typeof v!=='string')throw Error('story_oidc_failed');return v;}
async function call(action,headers={},body){const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+await token(),'x-ootd-media-action':action,...headers},body,signal:AbortSignal.timeout(30000),redirect:'error'});if(!r.ok)throw Error('story_http_'+r.status);return await r.json();}
async function source(job){
 if(!uuid(job.id)||!uuid(job.lease))throw Error('story_job_invalid');
 const video=job.kind==='video',limit=video?videoMax:max,mime=video?'video/mp4':'image/jpeg';
 const url=new URL(job.url);if(url.origin!==origin||url.username||url.password||(video?!/^\/storage\/v1\/object\/sign\/ootd-social-media\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.mp4$/.test(url.pathname):!new RegExp('^/storage/v1/object/sign/ootd-instagram-editorial/'+job.id+'(?:/[a-f0-9-]{36})?\\.jpg$').test(url.pathname)))throw Error('story_source_invalid');
 const r=await fetch(url,{signal:AbortSignal.timeout(30000),redirect:'error'});if(!r.ok||!r.body||(r.headers.get('content-type')??'').split(';')[0]!==mime)throw Error('story_source_invalid');
 const reader=r.body.getReader(),parts=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw Error('story_source_limit');}parts.push(value);}}finally{reader.releaseLock();}
 return Buffer.concat(parts);
}
async function run(){const {removed}=await call('story-cleanup');console.log('Expired Story assets removed: '+removed);let ready=0,failed=0;for(let i=0;i<8;i++){
 const {job}=await call('story-claim');if(!job)break;const dir=await mkdtemp(join(tmpdir(),'ootd-story-'));
 try{const video=job.kind==='video',extension=video?'.mp4':'.jpg',input=join(dir,'source'+extension),output=join(dir,'story'+extension);if(job.kind==='text'){if(!uuid(job.id)||!uuid(job.lease))throw Error('story_job_invalid');await renderStoryText(job.caption,dir,output);}else{await writeFile(input,await source(job));if(video)await renderVideo(input,output);else await renderStoryPhoto(input,output);}const data=await readFile(output);await call('story-upload',{'x-ootd-media-job':job.id,'x-ootd-media-lease':job.lease,'Content-Type':video?'video/mp4':'image/jpeg','Content-Length':String(data.length)},data);ready++;}
 catch{failed++;console.log('Story artwork deferred; lease recovery retained.');}finally{await rm(dir,{recursive:true,force:true});}
 }console.log('Story artwork ready: '+ready+'; deferred: '+failed);if(failed)throw Error('story_batch_deferred');
}
async function selfTest(){const dir=await mkdtemp(join(tmpdir(),'ootd-story-test-'));try{const input=join(dir,'source.jpg'),output=join(dir,'story.jpg');await command('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','color=c=blue:s=1080x1350','-frames:v','1','-q:v','3',input]);await renderStoryPhoto(input,output);
 const v=join(dir,'source.mp4'),story=join(dir,'story.mp4');
 await command('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i','testsrc2=s=320x240:r=30','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','4','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',v]);
 await renderVideo(v,story);
 const caption="Padu padan warna netral itu sederhana, tapi detail kecil bisa membuat penampilan lebih personal. ".repeat(6).trim();
 await renderStoryText(caption,dir,join(dir,'text.jpg'));
 await renderStoryText("Kalau ingin tampil rapi, pilihan warna dan tekstur 100% bisa disesuaikan. Jangan buru-buru; coba lihat lemari sendiri.",dir,join(dir,'literal.jpg'));
 console.log('Story 9:16 image, editorial text and disclosed video self-test passed.');}finally{await rm(dir,{recursive:true,force:true});}}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)try{if(process.argv.includes('--self-test'))await selfTest();else await run();}catch(e){console.error('Story worker stopped: '+(String(e?.message).match(/^story_[a-z0-9_]{1,60}$/)?.[0]??'story_worker_failed'));process.exitCode=1;}
