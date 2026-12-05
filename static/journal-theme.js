// Share the storefront's storage key, event and default (light).
(function(){
 const root=document.documentElement,button=document.querySelector('.theme-toggle');
 if(!button)return;
 function sync(){const dark=root.dataset.theme==='dark';button.setAttribute('aria-pressed',String(dark));button.title=dark?'Mode terang':'Mode gelap';}
 button.addEventListener('click',function(){const next=root.dataset.theme==='dark'?'light':'dark';root.dataset.theme=next;try{localStorage.setItem('ootd-theme',next);}catch{}window.dispatchEvent(new Event('ootd-theme-change'));});
 window.addEventListener('ootd-theme-change',sync);
 window.addEventListener('storage',function(event){if(event.key==='ootd-theme'||event.key===null){try{root.dataset.theme=localStorage.getItem('ootd-theme')==='dark'?'dark':'light';}catch{}sync();}});
 window.addEventListener('pageshow',function(){try{root.dataset.theme=localStorage.getItem('ootd-theme')==='dark'?'dark':'light';}catch{}sync();});
 sync();
})();

// Journal event counts are anonymous and separate from GA4 and marketplace clicks.
(function(){
 const article=document.querySelector('[data-journal-slug]');if(!article||location.origin!=='https://ootd.web.id')return;
 const disabled=()=>{if(navigator.doNotTrack==='1'||navigator.doNotTrack==='yes'||navigator.globalPrivacyControl===true)return true;try{return localStorage.getItem('ootd-traffic-optout-v1')==='1';}catch{return true;}};
 if(disabled())return;
 const sources=['direct','facebook','instagram','threads','pinterest','whatsapp','google','other'],aliases={fb:'facebook',facebook:'facebook',ig:'instagram',instagram:'instagram',threads:'threads',pinterest:'pinterest',pin:'pinterest',wa:'whatsapp',whatsapp:'whatsapp',google:'google'};
 const params=new URLSearchParams(location.search),tag=(params.get('src')??params.get('utm_source')??'').trim().toLowerCase();
 let source='direct',sameSite=false;
 try{const ref=document.referrer?new URL(document.referrer):null;sameSite=ref?.origin===location.origin;
  if(tag)source=Object.hasOwn(aliases,tag)?aliases[tag]:'other';
  else if(sameSite){const old=JSON.parse(sessionStorage.getItem('ootd-traffic-source-v1')||'null');if(old&&sources.includes(old.source)&&Date.now()>=old.at&&Date.now()-old.at<1800000)source=old.source;}
  else if(ref){const h=ref.hostname.toLowerCase(),host=d=>h===d||h.endsWith('.'+d);source=host('facebook.com')||host('fb.com')?'facebook':host('instagram.com')?'instagram':host('threads.net')||host('threads.com')?'threads':host('pinterest.com')||host('pinterest.id')||host('pin.it')?'pinterest':host('whatsapp.com')||host('wa.me')?'whatsapp':/^([a-z0-9-]+\.)*google\.(com|co\.id|com\.sg|co\.uk|id)$/.test(h)?'google':'other';}
  sessionStorage.setItem('ootd-traffic-source-v1',JSON.stringify({source,at:Date.now()}));
 }catch{}
 const sent=new Set();
 function send(kind,extra={},once=true){
  if(disabled()||(once&&sent.has(kind)))return;if(once)sent.add(kind);
  void fetch(article.dataset.metricsEndpoint,{method:'POST',headers:{apikey:article.dataset.metricsKey,'Content-Type':'application/json'},credentials:'omit',cache:'no-store',keepalive:true,body:JSON.stringify({kind,slug:article.dataset.journalSlug,source,...extra})}).catch(()=>{});
 }
 send('view');
 article.addEventListener('click',e=>{const link=e.target instanceof Element?e.target.closest('a[data-product-slug]'):null;if(link&&article.contains(link))send('product_click',{product:link.dataset.productSlug},false);});
 const audio=article.querySelector('audio');
 if(audio){let requested=null,started=false;
  audio.addEventListener('play',()=>{if(!started)requested=performance.now();});
  audio.addEventListener('playing',()=>{if(started)return;started=true;send('audio_start');if(requested!==null)send('audio_start_ms',{value:Math.round(Math.min(120000,performance.now()-requested))});});
  audio.addEventListener('ended',()=>{if(started)send('audio_complete');});
 }
 // Lightweight field measurements: INP is explicitly a proxy, not official CrUX INP.
 let lcp=null,cls=0,session=0,first=0,last=0,interaction=null;
 const observers=[];
 function observe(type,callback,options={}){try{if(!PerformanceObserver.supportedEntryTypes.includes(type))return;const observer=new PerformanceObserver(list=>callback(list.getEntries()));observer.observe({type,buffered:true,...options});observers.push({observer,callback});}catch{}}
 observe('largest-contentful-paint',entries=>{for(const entry of entries)lcp=entry.startTime;});
 observe('layout-shift',entries=>{for(const entry of entries){if(entry.hadRecentInput)continue;const t=entry.startTime;if(last&&t-last<1000&&t-first<5000)session+=entry.value;else{first=t;session=entry.value;}last=t;cls=Math.max(cls,session);}});
 observe('event',entries=>{for(const entry of entries)if(entry.interactionId)interaction=Math.max(interaction??0,entry.duration);},{durationThreshold:16});
 let flushed=false;
 function flush(){if(flushed)return;flushed=true;for(const {observer,callback} of observers){callback(observer.takeRecords());observer.disconnect();}
  if(lcp!==null)send('lcp',{value:Math.min(120000,Math.round(lcp))});
  if(typeof PerformanceObserver!=='undefined' && PerformanceObserver.supportedEntryTypes?.includes('layout-shift'))send('cls',{value:Math.min(10000,Math.round(cls*1000))});
  if(interaction!==null)send('inp_proxy',{value:Math.min(120000,Math.round(interaction))});
  if(audio){const absolute=new URL(audio.getAttribute('src'),location.href).href;const transfers=performance.getEntriesByName(absolute).filter(e=>e.entryType==='resource'&&e.transferSize>0);const total=transfers.reduce((sum,e)=>sum+e.transferSize,0);if(total>0)send('audio_bytes',{value:Math.min(10000000,Math.round(total))});}
 }
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush();});window.addEventListener('pagehide',flush,{once:true});
})();

// Existing Gemini MP3 files have no word timestamps. Estimate sentence positions
// from the exact narrated title and body, without changing the text or audio.
(function(){
 const panel=document.querySelector('.narration'),article=document.querySelector('.article');if(!panel||!article)return;
 const audio=panel.querySelector('audio'),status=panel.querySelector('.narration-status'),follow=panel.querySelector('.narration-follow'),note=panel.querySelector('.narration-note');
 if(!audio||!status||!follow||!note)return;
 const checkbox=follow.querySelector('input'),title=article.querySelector('[data-narration-title]'),blocks=[...article.querySelectorAll('[data-narration-block]')];
 if(!title||!checkbox||!blocks.length)return;
 let segmenter=null;try{if(typeof Intl.Segmenter==='function')segmenter=new Intl.Segmenter('id',{granularity:'sentence'});}catch{}
 const sentences=value=>segmenter?[...segmenter.segment(value)].map(x=>x.segment):(value.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)|[.!?]+|[^.!?]+/g)??[value]);
 const cues=[];let total=0,active=-1,started=false,failed=false;
 function add(node,value,paragraphEnd=false){
  // Length plus a small pause allowance is only an estimate, never a timed transcript.
  const weight=Math.max(1,[...value.replace(/\s/g,'')].length)+(/[.!?]\s*$/.test(value)?7:3)+(paragraphEnd?10:0);
  node.classList.add('narration-cue');cues.push({node,start:total});total+=weight;
 }
 add(title,title.textContent??'',true);
 for(const block of blocks){
  const original=block.textContent??'';
  let segments=block.tagName==='H2'?[original]:sentences(original);
  if(segments.join('')!==original)segments=[original];
  const fragment=document.createDocumentFragment();
  segments.forEach((value,i)=>{
   if(!value.trim()){fragment.append(document.createTextNode(value));return;}
   const span=document.createElement('span');span.textContent=value;add(span,value,i===segments.length-1);fragment.append(span);
  });
  block.replaceChildren(fragment);
 }
 if(cues.length<2)return;
 follow.hidden=false;note.hidden=false;
 function clear(){if(active>=0)cues[active].node.classList.remove('is-reading');active=-1;}
 function state(label){if(status.textContent!==label)status.textContent=label;status.hidden=!label;}
 function sync(scroll=false){
  if(!started||failed||audio.ended){clear();return;}
  const duration=audio.duration;if(!Number.isFinite(duration)||duration<=0)return;
  const position=Math.max(0,Math.min(1,audio.currentTime/duration))*total;
  let lo=0,hi=cues.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(cues[mid].start<=position)lo=mid;else hi=mid-1;}
  if(active===lo)return;
  clear();active=lo;const node=cues[lo].node;node.classList.add('is-reading');
  if(scroll&&checkbox.checked&&!audio.paused){const rect=node.getBoundingClientRect();if(rect.top<0||rect.bottom>innerHeight*.84)node.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
 }
 audio.addEventListener('playing',()=>{started=true;failed=false;state('Sedang dibacakan');sync(true);});
 audio.addEventListener('pause',()=>{if(started&&!audio.ended&&!failed){state('Dijeda');sync();}});
 for(const event of ['timeupdate','seeking','seeked','durationchange','ratechange'])audio.addEventListener(event,()=>sync(event==='timeupdate'));
 audio.addEventListener('waiting',()=>{if(started&&!audio.paused&&!failed)state('Memuat suara');});
 audio.addEventListener('ended',()=>{started=false;clear();state('Selesai dibacakan');});
 audio.addEventListener('error',()=>{failed=true;started=false;clear();state('');});
 audio.addEventListener('emptied',()=>{started=false;clear();state('');});
})();

(function(){
 const panel=document.querySelector('.narration');if(!panel)return;
 const audio=panel.querySelector('audio'),speed=panel.querySelector('select'),auto=panel.querySelector('input'),message=panel.querySelector('.narration-message');
 try{auto.checked=localStorage.getItem('ootd-journal-autoplay')==='1';}catch{}
 auto.addEventListener('change',()=>{try{localStorage.setItem('ootd-journal-autoplay',auto.checked?'1':'0');}catch{}});
 speed.addEventListener('change',()=>{audio.playbackRate=Number(speed.value);});
 audio.addEventListener('playing',()=>{message.textContent='';});
 audio.addEventListener('error',()=>{message.textContent='Narasi belum dapat diputar. Muat ulang halaman untuk mencoba lagi.';});
 if(auto.checked||new URL(location.href).searchParams.get('dengarkan')==='1')audio.play().catch(()=>{message.textContent='Tekan tombol putar untuk mulai mendengarkan.';});
})();
