import {videoLimit} from '../lib/video-cache';

export async function prepareVideo(file:File):Promise<Blob>{
 if(file.size<=2*1024*1024&&file.type==='video/mp4')return file;
 // Keep compatible smaller originals when the browser cannot safely transcode audio.
 const video=document.createElement('video') as HTMLVideoElement & {captureStream?:()=>MediaStream};
 const canvas=document.createElement('canvas');
 const context=canvas.getContext('2d');
 const mp4Mime=['video/mp4;codecs=avc1.42001E,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2'].find(type=>globalThis.MediaRecorder?.isTypeSupported(type));
 // Never replace an MP4 source with WebM just to save space. Existing WebM is
 // still supported for the catalog on browsers without an MP4 encoder.
 if(!mp4Mime&&file.type==='video/mp4'){if(file.size<=videoLimit)return file;throw Error('Browser tidak mendukung kompresi MP4. Gunakan MP4 H.264/AAC maksimal 5 MB.');}
 if(!mp4Mime&&file.size<=2*1024*1024)return file;
 const mime=mp4Mime??['video/webm;codecs=vp8,opus','video/webm'].find(type=>globalThis.MediaRecorder?.isTypeSupported(type));
 const format=mime?.startsWith('video/mp4')?'video/mp4':'video/webm';
 const unsupported='Browser ini belum bisa mengompres video. Gunakan Chrome desktop atau pilih MP4/WebM maksimal 5 MB.';
 if(!mime||!context||!video.captureStream||!canvas.captureStream){if(file.size<=videoLimit)return file;throw Error(unsupported);}
 const url=URL.createObjectURL(file);
 let source:MediaStream|undefined;
 let output:MediaStream|undefined;
 let timer:number|undefined;
 let deadline:number|undefined;
 let recorder:MediaRecorder|undefined;
 try{
  video.preload='auto';
  video.playsInline=true;
  video.muted=true;
  await new Promise<void>((resolve,reject)=>{
   deadline=window.setTimeout(()=>reject(Error('Video terlalu lama dibaca.')),10000);
   video.onloadedmetadata=()=>resolve();
   video.onerror=()=>reject(Error('Video tidak dapat dibaca.'));
   video.src=url;
  });
  clearTimeout(deadline);
  if(!Number.isFinite(video.duration)||video.duration<=0||video.duration>60||!video.videoWidth||!video.videoHeight)
   throw Error('Untuk kompresi otomatis, gunakan video berdurasi maksimal 60 detik.');
  const scale=Math.min(1,720/Math.max(video.videoWidth,video.videoHeight));
  canvas.width=Math.max(2,Math.round(video.videoWidth*scale/2)*2);
  canvas.height=Math.max(2,Math.round(video.videoHeight*scale/2)*2);
  source=video.captureStream();
  await video.play();
  output=canvas.captureStream(24);
  source.getAudioTracks().forEach(track=>output!.addTrack(track));
  // Do not silently strip audio on browsers lacking a captured audio track.
  if(!source.getAudioTracks().length){if(file.size<=videoLimit)return file;throw Error('Audio sumber belum dapat dipastikan. Gunakan video yang sudah dikompres maksimal 5 MB.');}
  const encoder=new MediaRecorder(output,{mimeType:mime,videoBitsPerSecond:Math.min(700000,Math.max(250000,Math.floor((2.5*1024*1024*8)/video.duration)-96000)),audioBitsPerSecond:96000});
  recorder=encoder;
  const parts:Blob[]=[];
  const result=await new Promise<Blob>((resolve,reject)=>{
   encoder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
   encoder.onstop=()=>{
    const actual=encoder.mimeType.split(';')[0].trim().toLowerCase();
    if(actual!==format){reject(Error('Format hasil kompresi tidak sesuai.'));return;}
    resolve(new Blob(parts,{type:format}));
   };
   encoder.onerror=()=>reject(Error('Kompresi video gagal.'));
   video.onended=()=>{if(encoder.state!=='inactive')encoder.stop();};
   deadline=window.setTimeout(()=>reject(Error('Kompresi terlalu lama. Biarkan tab aktif dan coba lagi.')),75000);
   const draw=()=>context.drawImage(video,0,0,canvas.width,canvas.height);
   draw();
   encoder.start(1000);
   timer=window.setInterval(draw,1000/24);
   if(video.ended)encoder.stop();
  });
  if(file.type===format&&file.size<=videoLimit&&file.size<=result.size)return file;
  if(!result.size||result.size>videoLimit)throw Error('Hasil kompresi melebihi 5 MB. Gunakan klip lebih pendek.');
  return result;
 }finally{
  clearInterval(timer);clearTimeout(deadline);
  if(recorder&&recorder.state!=='inactive')recorder.stop();
  video.pause();source?.getTracks().forEach(track=>track.stop());output?.getTracks().forEach(track=>track.stop());
  video.removeAttribute('src');video.load();URL.revokeObjectURL(url);
 }
}
