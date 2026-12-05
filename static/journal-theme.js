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
