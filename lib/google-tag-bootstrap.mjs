// Initialize the event queue synchronously, but keep the third-party download out of the first rendering opportunity.
export const googleTag = `\n;(function(w,d){
 function permitted(){if(w.location.origin!=='https://ootd.web.id')return false;try{if(w.localStorage.getItem('ootd-traffic-optout-v1')==='1')return false;}catch{}return w.navigator.doNotTrack!=='1'&&w.navigator.doNotTrack!=='yes'&&w.navigator.globalPrivacyControl!==true;}
 if(!permitted())return;
 w.dataLayer=w.dataLayer||[];w.gtag=w.gtag||function(){w.dataLayer.push(arguments);};w.gtag('js',new Date());w.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
 var started=false;function load(){if(started||!permitted())return;started=true;var s=d.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtm.js?id=GTM-NHL978LL';d.head.appendChild(s);}
 if(typeof w.requestAnimationFrame==='function')w.requestAnimationFrame(function(){w.setTimeout(load,0);});else w.setTimeout(load,0);
 w.setTimeout(load,800);
})(window,document);\n`;
