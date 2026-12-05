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
