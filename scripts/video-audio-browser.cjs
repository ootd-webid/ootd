const {chromium}=require('/tmp/ootd-browser/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ootd-audio-regression-'));
const run=(program,args)=>execFileSync(program,args,{encoding:'utf8',stdio:['ignore','pipe','pipe']});
(async()=>{
 let browser;
 try{
  const input=path.join(dir,'source.mp4');
  run('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=s=320x240:r=24','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','3','-c:v','libx264','-pix_fmt','yuv420p','-threads','1','-c:a','aac','-movflags','+faststart',input]);
  const free=Buffer.alloc(6*1024*1024);free.writeUInt32BE(free.length,0);free.write('free',4);
  const mp4Source=Buffer.concat([fs.readFileSync(input),free]);
  // Playwright's Chromium build may lack the licensed AAC decoder. Use an
  // actual large VP8/Opus video for mandatory audio coverage on all builds.
  const webm=path.join(dir,'source.webm');
  run('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','nullsrc=s=960x540:r=24,noise=alls=100:allf=t+u','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','3','-c:v','libvpx','-deadline','realtime','-cpu-used','8','-threads','2','-b:v','30M','-crf','4','-c:a','libopus',webm]);
  const webmSource=fs.readFileSync(webm);
  assert.ok(webmSource.length>5*1024*1024&&webmSource.length<=25*1024*1024,'fixture must exercise actual compression');
  const js=require('esbuild').buildSync({entryPoints:['admin-client/video.ts'],bundle:true,platform:'browser',format:'iife',globalName:'OotdVideo',write:false}).outputFiles[0].text;
  browser=await chromium.launch();
  const capability=await browser.newPage();
  const mp4Supported=await capability.evaluate(()=>!!document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'));
  await capability.close();
  const fixtures=[{mime:'video/webm',source:webmSource},...(mp4Supported?[{mime:'video/mp4',source:mp4Source}]:[])];
  if(!mp4Supported)console.log('MP4/AAC decode unavailable in CI Chromium; mandatory VP8/Opus audio coverage remains.');
  for(const {mime,source} of fixtures)for(const graph of [true,false]){
   const page=await browser.newPage();
   try{
    await page.setContent('<button id="start">Start</button>');
    await page.addScriptTag({content:js});
    await page.evaluate(({graph,base64,mime})=>{
     const native=HTMLMediaElement.prototype.captureStream;
     if(!graph){
      // Real recorder and real audio; simulate mobile end-of-playback track removal.
      HTMLMediaElement.prototype.captureStream=function(){
       const stream=native.call(this),original=stream.getAudioTracks.bind(stream),element=this;
       stream.getAudioTracks=()=>element.ended?[]:original();
       return stream;
      };
     }
     const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
     window.result=new Promise((resolve,reject)=>{
      document.querySelector('#start').onclick=async()=>{
       const context=graph?OotdVideo.beginVideoAudio():undefined;
       try{
        if(graph){if(!context)throw Error('AudioContext unavailable');await context.resume();if(context.state!=='running')throw Error('AudioContext not running');}
        const out=await OotdVideo.prepareVideo(new Blob([bytes],{type:mime}),false,undefined,undefined,true,context);
        resolve({type:out.type,bytes:Array.from(new Uint8Array(await out.arrayBuffer()))});
       }catch(e){reject(e);}finally{if(context)await context.close();}
      };
     });
    },{graph,mime,base64:source.toString('base64')});
    await page.click('#start');
    const result=await page.evaluate(()=>window.result);
    const bytes=Buffer.from(result.bytes);
    assert.ok(bytes.length>0&&bytes.length<=5*1024*1024);
    const output=path.join(dir,graph?'graph.webm':'capture.webm');fs.writeFileSync(output,bytes);
    const probe=JSON.parse(run('ffprobe',['-v','error','-show_streams','-of','json',output]));
    assert.ok(probe.streams.some(s=>s.codec_type==='video'),'missing video');
    assert.ok(probe.streams.some(s=>s.codec_type==='audio'),'missing audio');
    // A silent audio track alone is not enough: verify the recorded sine is audible.
    const diagnostic=require('node:child_process').spawnSync('ffmpeg',['-nostdin','-hide_banner','-i',output,'-map','0:a:0','-af','volumedetect','-f','null','-'],{encoding:'utf8'});
    assert.equal(diagnostic.status,0);
    const level=Number(diagnostic.stderr.match(/mean_volume: (-?[0-9.]+) dB/)?.[1]);
    assert.ok(Number.isFinite(level)&&level>-45,'captured audio is silent: '+level);
    const duration=Number(run('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',output]).trim());
    // Live WebM can lack container duration. Verify actual decoded samples instead.
    const samples=execFileSync('ffmpeg',['-nostdin','-v','error','-i',output,'-map','0:a:0','-ac','1','-ar','16000','-f','s16le','-']);
    assert.ok(samples.length>=2*16000*2,'audio truncated');
    if(Number.isFinite(duration))assert.ok(duration>=2.5&&duration<=4.5,'duration changed');
    console.log('Video audio regression passed: '+mime+' '+(graph?'stable audio graph':'capture stream end removal'));
   }finally{await page.close();}
  }
 }finally{await browser?.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
