'use client';
import {useState,useEffect,useRef} from 'react';
import {publicVideo} from '../static/catalog';
export default function ProductVideo({path,popup=false,onAspectRatio}:{path:string;popup?:boolean;onAspectRatio?:(ratio:number)=>void}){
 const [url,setUrl]=useState(''),[failed,setFailed]=useState(false),[playing,setPlaying]=useState(false),[muted,setMuted]=useState(false),[repeat,setRepeat]=useState(popup),[time,setTime]=useState(0),[duration,setDuration]=useState(0);
 const [loadAttempt,setLoadAttempt]=useState(0);
 const cacheStarted=useRef('');
 function cacheLoadedVideo(v:HTMLVideoElement,ended=false){
  if(!url||url.startsWith('blob:')||cacheStarted.current===url||!Number.isFinite(v.duration)||v.duration<=0||(!ended&&v.currentTime<.5))return;
  const complete=ended||(v.buffered.length===1&&v.buffered.start(0)<.15&&v.buffered.end(0)>=v.duration-.15);
  if(!complete)return;cacheStarted.current=url;
  void import('../lib/video-cache').then(({cacheProductVideo})=>cacheProductVideo(path,url)).catch(()=>{});
 }
 const player=useRef<HTMLVideoElement>(null),frame=useRef<HTMLDivElement>(null);
 const [controlsVisible,setControlsVisible]=useState(true);
 const hideTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const pointerActive=useRef(false);
 function clearHide(){if(hideTimer.current!==null){clearTimeout(hideTimer.current);hideTimer.current=null;}}
 function scheduleHide(){
  clearHide();
  if(!player.current||player.current.paused||pointerActive.current)return;
  hideTimer.current=setTimeout(()=>{
   if(!player.current?.paused&&!pointerActive.current&&!frame.current?.querySelector(':focus-visible'))setControlsVisible(false);
  },2500);
 }
 function revealControls(){setControlsVisible(true);scheduleHide();}
 function toggleControls(){
  if(!player.current||player.current.paused){revealControls();return;}
  if(controlsVisible){clearHide();setControlsVisible(false);}else revealControls();
 }
 useEffect(()=>()=>{if(hideTimer.current!==null)clearTimeout(hideTimer.current);},[]);
 useEffect(()=>{
  if(playing){revealControls();}else{clearHide();setControlsVisible(true);}
  return clearHide;
 },[playing]);
 useEffect(()=>{
  let active=true;let objectUrl='';
  const source=loadAttempt===0
   ?import('../lib/video-cache').then(({openProductVideo})=>openProductVideo(path,()=>publicVideo(path)))
   :publicVideo(path);
  void source.then(value=>{
   if(value.startsWith('blob:'))objectUrl=value;
   if(active){setUrl(value);setFailed(!value);}else if(objectUrl)URL.revokeObjectURL(objectUrl);
  }).catch(()=>{if(active)setFailed(true);});
  return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[path,loadAttempt]);
 useEffect(()=>{
  const v=player.current;if(!v||!url)return;
  // Do not silently mute: a rejected unmuted start leaves the visible play control available.
  const play=()=>{if(document.visibilityState==='visible')void v.play().catch(()=>{});};
  const automatic=popup||(!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&!(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData);
  if(automatic)play();
  const observer=!popup&&typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{if(entries[0]&&entries[0].intersectionRatio<0.1)v.pause();},{threshold:0.1}):null;
  observer?.observe(v);
  const visibility=()=>{if(document.visibilityState!=='visible')v.pause();};
  document.addEventListener('visibilitychange',visibility);
  return()=>{observer?.disconnect();document.removeEventListener('visibilitychange',visibility);v.pause();};
 },[url,popup]);
 function togglePlay(){const v=player.current;if(!v)return;if(v.paused)void v.play().catch(()=>{});else v.pause();}
 function toggleMute(){const v=player.current;if(v){v.muted=!v.muted;setMuted(v.muted);}}
 function toggleRepeat(){const v=player.current;if(v){v.loop=!v.loop;setRepeat(v.loop);}}
 function fullscreen(){const el=frame.current;if(!el)return;if(document.fullscreenElement){void document.exitFullscreen().catch(()=>{});return;}if(el.requestFullscreen){void el.requestFullscreen().catch(()=>{});return;}const v=player.current as (HTMLVideoElement&{webkitEnterFullscreen?:()=>void})|null;v?.webkitEnterFullscreen?.();}
 function syncAspectRatio(v:HTMLVideoElement){if(v.videoWidth>0&&v.videoHeight>0)onAspectRatio?.(v.videoWidth/v.videoHeight);}
 const formatTime=(seconds:number)=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
 const controlIcon=(d:string)=><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>;
 return <div className="media-player" ref={frame} data-controls-visible={controlsVisible} tabIndex={0} role="group" aria-label="Pemutar video"
  onPointerMove={e=>{if(e.pointerType==='mouse'&&!pointerActive.current)revealControls();}}
  onPointerDownCapture={()=>{pointerActive.current=true;clearHide();}}
  onPointerUpCapture={()=>{pointerActive.current=false;scheduleHide();}}
  onPointerCancelCapture={()=>{pointerActive.current=false;scheduleHide();}}
  onLostPointerCapture={()=>{pointerActive.current=false;scheduleHide();}}
  onFocus={e=>{if(e.target.matches(':focus-visible'))revealControls();}}
  onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))scheduleHide();}}
  onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key===' '||e.key==='Enter')){e.preventDefault();revealControls();}}}>
  {url&&!failed?<><video ref={player} aria-label="Video produk" playsInline autoPlay={popup} loop={repeat} preload="metadata" src={url} className="product-video" onClick={toggleControls} onLoadedMetadata={e=>syncAspectRatio(e.currentTarget)} onResize={e=>syncAspectRatio(e.currentTarget)} onError={()=>{if(loadAttempt===0){setUrl('');setLoadAttempt(1);}else setFailed(true);}} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={e=>{setPlaying(false);cacheLoadedVideo(e.currentTarget,true);}} onVolumeChange={e=>setMuted(e.currentTarget.muted||e.currentTarget.volume===0)} onTimeUpdate={e=>{setTime(e.currentTarget.currentTime);cacheLoadedVideo(e.currentTarget);}} onProgress={e=>cacheLoadedVideo(e.currentTarget)} onDurationChange={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)}/>
   <div className="video-controls" role="group" aria-label="Kontrol video">
    {!popup&&<input type="range" className="video-progress" aria-label="Posisi video" min={0} max={duration||1} step={0.1} value={Math.min(time,duration||1)} disabled={!duration} onChange={e=>{const v=player.current;if(v){v.currentTime=Number(e.target.value);setTime(v.currentTime);revealControls();}}}/>}
    <div className="video-control-row">
     <button type="button" aria-label={playing?'Jeda video':'Putar video'} title={playing?'Jeda':'Putar'} onClick={()=>{togglePlay();revealControls();}}>{controlIcon(playing?'M9 5v14M15 5v14':'m8 5 11 7-11 7Z')}</button>
     {popup&&<><span className="video-time" aria-hidden="true">{formatTime(time)} / {formatTime(duration)}</span><input type="range" className="video-progress" aria-label="Posisi video" min={0} max={duration||1} step={0.1} value={Math.min(time,duration||1)} disabled={!duration} onChange={e=>{const v=player.current;if(v){v.currentTime=Number(e.target.value);setTime(v.currentTime);revealControls();}}}/></>}
     <button type="button" aria-label={muted?'Aktifkan suara':'Matikan suara'} title={muted?'Aktifkan suara':'Matikan suara'} aria-pressed={muted} onClick={()=>{toggleMute();revealControls();}}>{controlIcon(muted?'M3 9v6h4l5 4V5L7 9H3m13 1 5 5m0-5-5 5':'M3 9v6h4l5 4V5L7 9H3m13-1a6 6 0 0 1 0 8m2-10a9 9 0 0 1 0 12')}</button>
     <button type="button" className="video-repeat" aria-label="Ulangi video" title={repeat?'Repeat aktif':'Repeat nonaktif'} aria-pressed={repeat} onClick={()=>{toggleRepeat();revealControls();}}>{controlIcon('m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3')}</button>
     {!popup&&<button type="button" aria-label="Video layar penuh" title="Layar penuh" onClick={()=>{fullscreen();revealControls();}}>{controlIcon('M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5')}</button>}
    </div>
   </div></>:<div className="video-load-status"><p role="status">{failed?'Video belum dapat diputar.':'Memuat video…'}</p>{failed&&<button type="button" className="chip" onClick={()=>{setUrl('');setFailed(false);setLoadAttempt(previous=>previous+1);}}>Coba lagi</button>}</div>}

 </div>;
}
