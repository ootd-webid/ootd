import {videoUploadLimit,videoRenditionLimit} from '../lib/video-policy';
import {chooseVideoEncoder} from '../lib/video-encoder';
import {exportMaxSeconds,videoExportTiming} from '../lib/video-export-timing';

// Resume during the file-picker event, before async storage/auth work loses activation.
export function beginVideoAudio(){
 try{if(typeof AudioContext==='undefined')return undefined;const context=new AudioContext();void context.resume().catch(()=>{});return context;}catch{return undefined;}
}

export async function prepareVideo(file:Blob,mp4Download=false,onProgress?:(seconds:number,duration:number|null)=>void,signal?:AbortSignal,preferWebm=false,audioContext?:AudioContext):Promise<Blob>{
 if(mp4Download&&file.type==='video/mp4')return file;
 if(!mp4Download&&file.size<=videoRenditionLimit){onProgress?.(1,1);return file;}
 const limit=mp4Download?videoUploadLimit:videoRenditionLimit;
 const noEncoder='Browser ini tidak mendukung konversi MP4. Buka Studio dengan Chrome desktop yang mendukung encoder MP4.';
 // Keep compatible smaller originals when the browser cannot safely transcode audio.
 const video=document.createElement('video') as HTMLVideoElement & {captureStream?:()=>MediaStream};
 const canvas=document.createElement('canvas');
 const context=canvas.getContext('2d');
 const mime=chooseVideoEncoder(type=>globalThis.MediaRecorder?.isTypeSupported(type)===true,mp4Download,preferWebm);
 if(mp4Download&&!mime)throw Error(noEncoder);
 const format=mime?.startsWith('video/mp4')?'video/mp4':'video/webm';
 const unsupported='Browser ini belum bisa mengompres video. Gunakan Chrome desktop atau pilih MP4/WebM maksimal 5 MB.';
 if(!mime||!context||!canvas.captureStream||(!video.captureStream&&!audioContext)){if(mp4Download)throw Error(noEncoder);if(file.size<=videoRenditionLimit)return file;throw Error(unsupported);}
 if(signal?.aborted)throw Error('Kompresi dibatalkan.');
 const url=URL.createObjectURL(file);
 let source:MediaStream|undefined;
 let output:MediaStream|undefined;
 let audioSource:MediaElementAudioSourceNode|undefined;
 let audioDestination:MediaStreamAudioDestinationNode|undefined;
 let audioTrack:MediaStreamTrack|undefined;
 let graphAudio=false;
 let timer:number|undefined;
 let deadline:number|undefined;
 let recorder:MediaRecorder|undefined;
 let rejectAbort:(error:Error)=>void=()=>{};
 const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
 const cancel=()=>rejectAbort(Error('Kompresi dibatalkan.'));
 signal?.addEventListener('abort',cancel,{once:true});
 const wait=<T>(task:Promise<T>)=>Promise.race([task,aborted]);
 try{
  video.preload='auto';
  video.playsInline=true;
  video.muted=true;
  await wait(new Promise<void>((resolve,reject)=>{
   deadline=window.setTimeout(()=>reject(Error('Video terlalu lama dibaca.')),10000);
   video.onloadedmetadata=()=>resolve();
   video.onerror=()=>reject(Error('Video tidak dapat dibaca.'));
   video.src=url;
  }));
  clearTimeout(deadline);
  if(!video.videoWidth||!video.videoHeight)throw Error('Dimensi video tidak dapat dibaca.');
  if(!mp4Download&&Number.isFinite(video.duration)&&video.duration>180)throw Error('Video lebih dari 180 detik; gunakan klip yang lebih pendek.');
  // Live WebM may have no duration metadata. Export until the actual ended
  // event rather than assuming an infinite/unknown duration is too long.
  const timing=mp4Download?videoExportTiming(video.duration,file.size):null;
  const knownDuration=Number.isFinite(video.duration)&&video.duration>0?video.duration:null;
  onProgress?.(0,knownDuration);
  const scale=Math.min(1,(mp4Download?1080:720)/Math.max(video.videoWidth,video.videoHeight));
  canvas.width=Math.max(2,Math.round(video.videoWidth*scale/2)*2);
  canvas.height=Math.max(2,Math.round(video.videoHeight*scale/2)*2);
  // A Web Audio destination remains stable even when HTMLMediaElement capture
  // tracks are removed at end of playback. Never connect to device speakers.
  if(audioContext?.state==='running'){
   try{
    audioDestination=audioContext.createMediaStreamDestination();
    audioSource=audioContext.createMediaElementSource(video);
    audioSource.connect(audioDestination);
    audioTrack=audioDestination.stream.getAudioTracks()[0];
    graphAudio=!!audioTrack;
    if(graphAudio)video.muted=false;
   }catch{audioSource?.disconnect();audioDestination?.stream.getTracks().forEach(t=>t.stop());audioTrack=undefined;graphAudio=false;}
  }
  if(!graphAudio){if(!video.captureStream)throw Error('Browser tidak dapat mengambil audio video.');source=video.captureStream();}
  await wait(new Promise<void>((resolve,reject)=>{
   deadline=window.setTimeout(()=>reject(Error('Pemutar video tidak dapat memulai kompresi.')),8000);
   video.play().then(resolve,reject);
  }));
  clearTimeout(deadline);
  video.pause();
  if(video.currentTime>0){await wait(new Promise<void>((resolve,reject)=>{deadline=window.setTimeout(()=>reject(Error('Video tidak dapat kembali ke awal.')),8000);video.onseeked=()=>resolve();video.currentTime=0;}));clearTimeout(deadline);video.onseeked=null;}
  // Capture tracks after playback begins; silent clips legitimately have no audio.
  output=canvas.captureStream(24);
  // Snapshot the actual recorder input, not the transient playback stream.
  const capturedAudio=graphAudio?(audioTrack?[audioTrack]:[]):source?.getAudioTracks()??[];
  capturedAudio.forEach(track=>output!.addTrack(track));
  const recordedAudio=capturedAudio.length>0;
  const audioProbe=video as HTMLVideoElement & {webkitAudioDecodedByteCount?:number;audioTracks?:{length:number}};
  if(!recordedAudio&&(Number(audioProbe.webkitAudioDecodedByteCount)>0||Number(audioProbe.audioTracks?.length)>0))throw Error('Browser tidak dapat mempertahankan audio asli.');
  // If an audio track appears late, fail instead of silently losing it.
  let lateAudio=false;
  source?.addEventListener('addtrack',event=>{if(event.track.kind==='audio'&&!capturedAudio.includes(event.track)&&!video.ended){lateAudio=true;if(recorder?.state==='recording')recorder.stop();}});
  const encoder=new MediaRecorder(output,{mimeType:mime,videoBitsPerSecond:timing?.bitrate??Math.min(700000,Math.max(100000,Math.floor((4*1024*1024*8)/(knownDuration??180))-96000)),audioBitsPerSecond:96000});
  recorder=encoder;
  const parts:Blob[]=[];let bytes=0,completed=false;
  const result=await wait(new Promise<Blob>((resolve,reject)=>{
   encoder.ondataavailable=e=>{if(!e.data.size)return;bytes+=e.data.size;if(bytes>limit){reject(Error(mp4Download?'Hasil konversi MP4 melebihi 25 MB.':'Hasil kompresi melebihi 5 MB.'));if(encoder.state!=='inactive')encoder.stop();return;}parts.push(e.data);};
   encoder.onstop=()=>{
    if(!completed){reject(Error('Konversi MP4 belum mencapai akhir video.'));return;}
    const actual=encoder.mimeType.split(';')[0].trim().toLowerCase();
    if(actual!==format){reject(Error('Format hasil kompresi tidak sesuai.'));return;}
    resolve(new Blob(parts,{type:format}));
   };
   encoder.onerror=()=>reject(Error('Kompresi video gagal.'));
   video.onended=()=>{completed=true;if(encoder.state!=='inactive')encoder.stop();};
   video.onerror=()=>reject(Error('Video tidak dapat dibaca sampai selesai.'));
   video.ontimeupdate=()=>{onProgress?.(video.currentTime,Number.isFinite(video.duration)&&video.duration>0?video.duration:null);if(video.currentTime>(mp4Download?exportMaxSeconds:180)){reject(Error(mp4Download?'Durasi video melebihi batas konversi 10 menit.':'Kompresi video melewati batas 180 detik.'));if(encoder.state!=='inactive')encoder.stop();}};
   deadline=window.setTimeout(()=>reject(Error('Kompresi terlalu lama. Biarkan tab aktif dan coba lagi.')),timing?.timeout??Math.min(205000,Math.max(30000,(knownDuration??180)*1000+20000)));
   const draw=()=>context.drawImage(video,0,0,canvas.width,canvas.height);
   draw();
   encoder.start(1000);
   timer=window.setInterval(draw,1000/24);
   void video.play().catch(()=>reject(Error('Pemutaran saat kompresi gagal.')));
   if(video.ended){completed=true;encoder.stop();}
  }));
  if(lateAudio||(graphAudio&&audioContext?.state!=='running')||(!recordedAudio&&(Number(audioProbe.webkitAudioDecodedByteCount)>0||Number(audioProbe.audioTracks?.length)>0)))throw Error('Audio sumber tidak dapat dipertahankan.');
  if(!mp4Download&&file.type===format&&file.size<=videoRenditionLimit&&file.size<=result.size)return file;
  if(!result.size||result.size>limit)throw Error(mp4Download?'Hasil konversi MP4 melebihi batas 25 MB.':'Hasil kompresi melebihi 5 MB. Gunakan klip lebih pendek.');
  return result;
 }catch(e){
  // A compatible original within the web limit is preferable to a failed compression.
  if(!mp4Download&&file.size<=videoRenditionLimit)return file;
  throw e;
 }finally{
  signal?.removeEventListener('abort',cancel);
  clearInterval(timer);clearTimeout(deadline);
  video.onloadedmetadata=null;video.onseeked=null;video.onended=null;video.onerror=null;video.ontimeupdate=null;
  if(recorder){recorder.ondataavailable=null;recorder.onstop=null;recorder.onerror=null;}
  if(recorder&&recorder.state!=='inactive')recorder.stop();
  video.pause();audioSource?.disconnect();audioDestination?.stream.getTracks().forEach(track=>track.stop());source?.getTracks().forEach(track=>track.stop());output?.getTracks().forEach(track=>track.stop());
  video.removeAttribute('src');video.load();URL.revokeObjectURL(url);
 }
}
