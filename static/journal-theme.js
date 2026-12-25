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

// Custom controls and estimated sentence cues for existing Gemini MP3 files.
(function(){
 const panel=document.querySelector('.narration'),article=document.querySelector('.article');if(!panel||!article)return;
 const audio=panel.querySelector('audio'),play=panel.querySelector('.narration-play'),progress=panel.querySelector('.narration-progress'),time=panel.querySelector('.narration-time'),speed=panel.querySelector('.narration-speed'),auto=panel.querySelector('.narration-auto'),follow=panel.querySelector('.narration-follow'),message=panel.querySelector('.narration-message');
 if(!audio||!play||!progress||!time||!speed||!auto||!follow||!message)return;
 const rates=[.75,1,1.25,1.5,2],declared=Number(panel.dataset.duration),pressed=b=>b.getAttribute('aria-pressed')==='true';
 const toggle=(b,on)=>b.setAttribute('aria-pressed',String(on));
 const format=value=>{const s=Math.max(0,Math.floor(value||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
 let pending=false,attempt=0,started=false,failed=false,active=-1,total=0;
 const cues=[],title=article.querySelector('[data-narration-title]'),blocks=[...article.querySelectorAll('[data-narration-block]')];
 let segmenter=null;try{if(typeof Intl.Segmenter==='function')segmenter=new Intl.Segmenter('id',{granularity:'sentence'});}catch{}
 const sentences=value=>segmenter?[...segmenter.segment(value)].map(x=>x.segment):(value.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)|[.!?]+|[^.!?]+/g)??[value]);
 function add(node,value,paragraphEnd=false){
  // No word timestamps exist. Character weights and pauses are estimates.
  const weight=Math.max(1,[...value.replace(/\s/g,'')].length)+(/[.!?]\s*$/.test(value)?7:3)+(paragraphEnd?10:0);
  node.classList.add('narration-cue');cues.push({node,start:total});total+=weight;
 }
 if(title)add(title,title.textContent??'',true);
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
 function clear(){if(active>=0)cues[active].node.classList.remove('is-reading');active=-1;}
 function scrollCue(){
  if(active<0||!pressed(follow)||audio.paused||audio.ended)return;
  const node=cues[active].node,rect=node.getBoundingClientRect();
  if(rect.top<0||rect.bottom>innerHeight*.84)node.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 }
 function syncCue(scroll=false){
  if(!started||failed||audio.ended||!cues.length){clear();return;}
  const duration=audio.duration;if(!Number.isFinite(duration)||duration<=0)return;
  const position=Math.max(0,Math.min(1,audio.currentTime/duration))*total;
  let lo=0,hi=cues.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(cues[mid].start<=position)lo=mid;else hi=mid-1;}
  if(active===lo)return;
  clear();active=lo;cues[lo].node.classList.add('is-reading');if(scroll)scrollCue();
 }
 function syncPlay(){
  const playing=pending||(!audio.paused&&!audio.ended);
  const label=playing?'Jeda audio':'Putar audio';
  play.dataset.playing=String(playing);play.setAttribute('aria-label',label);play.title=label;
 }
 function syncTrack(){
  const duration=Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:declared;
  if(!Number.isFinite(duration)||duration<=0)return;
  const current=Math.max(0,Math.min(duration,Number.isFinite(audio.currentTime)?audio.currentTime:0));
  progress.max=String(duration);progress.value=String(current);
  const label=format(current)+' / '+format(duration);time.textContent=label;progress.setAttribute('aria-valuetext',label);
 }
 function syncRate(){
  const rate=audio.playbackRate;speed.querySelector('output').textContent=String(rate).replace('.',',')+'×';
  speed.setAttribute('aria-label','Kecepatan audio '+String(rate).replace('.',',')+' kali');
 }
 async function requestPlay(){
  const request=++attempt;pending=true;message.textContent='';syncPlay();
  try{await audio.play();}catch(e){
   if(request!==attempt)return;
   if(e?.name!=='NotAllowedError'&&e?.name!=='AbortError')message.textContent='Audio belum dapat diputar. Coba lagi.';
  }finally{if(request===attempt){pending=false;syncPlay();}}
 }
 play.addEventListener('click',()=>{
  if(pending||(!audio.paused&&!audio.ended)){++attempt;pending=false;audio.pause();syncPlay();}
  else{if(audio.ended)audio.currentTime=0;void requestPlay();}
 });
 progress.addEventListener('input',()=>{
  const value=Number(progress.value);if(!Number.isFinite(value))return;
  try{audio.currentTime=value;syncTrack();syncCue(true);}catch{}
 });
 speed.addEventListener('click',()=>{const index=rates.indexOf(audio.playbackRate);audio.playbackRate=rates[(index+1)%rates.length];syncRate();});
 try{toggle(auto,localStorage.getItem('ootd-journal-autoplay')==='1');}catch{}
 auto.addEventListener('click',()=>{const on=!pressed(auto);toggle(auto,on);try{localStorage.setItem('ootd-journal-autoplay',on?'1':'0');}catch{}});
 // Follow-reading is on by default for every article. The icon toggles scrolling,
 // while the current sentence remains highlighted even when scrolling is off.
 toggle(follow,true);
 follow.addEventListener('click',()=>{toggle(follow,!pressed(follow));if(pressed(follow))scrollCue();});
 for(const element of [play,progress,speed,auto,follow])element.disabled=false;
 audio.addEventListener('play',syncPlay);
 audio.addEventListener('playing',()=>{pending=false;started=true;failed=false;message.textContent='';syncPlay();syncCue(true);});
 audio.addEventListener('pause',()=>{pending=false;syncPlay();syncCue();});
 for(const event of ['timeupdate','seeking','seeked','durationchange','loadedmetadata'])audio.addEventListener(event,()=>{syncTrack();syncCue(event==='timeupdate'||event==='seeked');});
 audio.addEventListener('ratechange',()=>{syncRate();syncCue();});
 audio.addEventListener('ended',()=>{pending=false;started=false;clear();syncPlay();syncTrack();});
 audio.addEventListener('error',()=>{++attempt;pending=false;failed=true;started=false;clear();syncPlay();message.textContent='Audio belum dapat diputar. Coba lagi.';});
 audio.addEventListener('emptied',()=>{pending=false;started=false;clear();syncPlay();syncTrack();});
 syncPlay();syncTrack();syncRate();
 if(pressed(auto)||new URL(location.href).searchParams.get('dengarkan')==='1')void requestPlay();
})();

(function(){
 const form=document.querySelector('.header-search'),input=form?.querySelector('input');
 if(!input)return;
 const grid=document.querySelector('.grid'),status=document.querySelector('.journal-search-status');
 const nav=document.querySelector('.journal-saved'),badge=nav?.querySelector('.nav-saved-count');
 const key='ootd-journal-saved';
 function readSaved(){try{const value=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(value)?[...new Set(value.filter(x=>typeof x==='string'&&x.length>0))]:[];}catch{return [];}}
 let saved=readSaved();
 const savedOnly=location.pathname.replace(/\/$/,'')==='/journal'&&new URL(location.href).searchParams.get('disimpan')==='1';
 if(savedOnly){nav?.setAttribute('aria-current','page');nav?.setAttribute('href','/journal');}
 function syncSaved(){
  if(nav){nav.setAttribute('aria-label','Artikel tersimpan ('+saved.length+')');nav.title=savedOnly?'Kembali ke semua artikel':'Artikel tersimpan';}
  if(badge){badge.hidden=saved.length===0;badge.textContent=saved.length>99?'99+':String(saved.length);}
  for(const button of grid?.querySelectorAll('[data-save]')??[]){const on=saved.includes(button.dataset.save);button.setAttribute('aria-pressed',String(on));button.setAttribute('title',on?'Hapus dari tersimpan':'Simpan artikel');const title=button.closest('.story')?.querySelector('h2')?.textContent||'';button.setAttribute('aria-label',(on?'Hapus dari tersimpan ':'Simpan artikel ')+title);}
 }
 syncSaved();
 window.addEventListener('storage',event=>{if(event.key!==key&&event.key!==null)return;saved=readSaved();syncSaved();if(grid&&savedOnly)void search();});
 window.addEventListener('pageshow',event=>{if(!event.persisted)return;saved=readSaved();syncSaved();if(grid&&savedOnly)void search();});
 if(!grid){return;}
 let loaded=false,loading,serial=0,topic='';
 const sort=document.querySelector('#journal-sort'),date=document.querySelector('#journal-date');
 grid.addEventListener('click',event=>{const button=event.target instanceof Element?event.target.closest('[data-save]'):null;if(!button)return;const slug=button.dataset.save;if(!slug)return;saved=saved.includes(slug)?saved.filter(x=>x!==slug):[...saved,slug];try{localStorage.setItem(key,JSON.stringify(saved));}catch{}syncSaved();if(savedOnly)void search();});
 for(const button of document.querySelectorAll('[data-topic-filter]'))button.addEventListener('click',()=>{topic=button.dataset.topicFilter;for(const item of document.querySelectorAll('[data-topic-filter]'))item.setAttribute('aria-pressed',String(item===button));void search();});
 sort?.addEventListener('change',search);date?.addEventListener('change',search);
 document.querySelector('.journal-reset')?.addEventListener('click',()=>{sort.value='baru';date.value='';void search();});
 syncSaved();
 const normalize=s=>s.toLocaleLowerCase('id').trim();
 async function allArticles(){
  if(loaded)return;
  if(loading)return loading;
  loading=(async()=>{
   let next=document.querySelector('.paging a:last-child');
   let url=Number(new URL(location.href).searchParams.get('page')||1)>1?'/journal':next?.textContent.includes('Berikutnya')?next.href:null;
   const seen=new Set();
   while(url&&!seen.has(url)){
    seen.add(url);
    const response=await fetch(url);
    if(!response.ok)throw Error('search');
    const doc=new DOMParser().parseFromString(await response.text(),'text/html');
    for(const card of doc.querySelectorAll('.grid .story')){
     const href=card.querySelector('a')?.getAttribute('href');
     if(!Array.from(grid.querySelectorAll('.story>a')).some(a=>a.getAttribute('href')===href))grid.append(document.importNode(card,true));
    }
    const link=Array.from(doc.querySelectorAll('.paging a')).find(a=>a.textContent.includes('Berikutnya'));
    url=link?new URL(link.getAttribute('href'),response.url).href:null;
   }
   loaded=true;
  })();
  try{await loading;}finally{loading=null;}
 }
 async function search(){
  const run=++serial,q=normalize(input.value);
  const url=new URL(location.href);if(q)url.searchParams.set('q',input.value);else url.searchParams.delete('q');history.replaceState(null,'',url);
  try{
   if(q||topic||date?.value||sort?.value==='lama'||savedOnly){status.textContent='Mencari artikel…';await allArticles();syncSaved();}
   if(run!==serial)return;
   let count=0;
   for(const card of grid.querySelectorAll('.story')){
    const text=card.querySelector('.story-copy')?.textContent||'';
    const wibDate=card.dataset.date?new Date(card.dataset.date).toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'}):'';
    const match=(!q||q.split(/\s+/).every(term=>normalize(text).includes(term)))&&(!topic||card.dataset.topic===topic)&&(!date?.value||wibDate===date.value)&&(!savedOnly||saved.includes(card.dataset.slug));
    card.hidden=!match;if(match)count++;
   }
   for(const card of Array.from(grid.querySelectorAll('.story')).sort((a,b)=>(Date.parse(b.dataset.date)-Date.parse(a.dataset.date))*(sort?.value==='lama'?-1:1)))grid.append(card);
   document.querySelector('.paging').hidden=!!q||loaded;
   status.textContent=(q||topic||date?.value||savedOnly)?(count?count+' artikel ditemukan':savedOnly?'Belum ada artikel tersimpan.':'Tidak ada artikel yang cocok. Coba kata lain.'):'';
  }catch{if(run===serial)status.textContent='Pencarian belum dapat dimuat. Coba lagi.';}
 }
 let timer;
 input.value=new URL(location.href).searchParams.get('q')||'';
 input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(search,250);});
 form.addEventListener('submit',e=>{e.preventDefault();clearTimeout(timer);void search();});
 if(input.value||savedOnly)void search();
})();

(function(){
 const form=document.querySelector('.header-search'),controls=document.querySelector('.journal-controls'),header=document.querySelector('.site-header .nav');
 if(!form||!controls||!header)return;
 const mobile=matchMedia('(max-width:620px)');
 function positionSearch(){
  if(mobile.matches)controls.prepend(form);
  else header.insertBefore(form,header.querySelector('nav'));
 }
 mobile.addEventListener('change',positionSearch);
 positionSearch();
})();
