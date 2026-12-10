// Queue analytics immediately. Give initial page resources precedence, without removing GTM or waiting for mandatory interaction.
export const googleTag = `\n;(function(w,d){
 function permitted(){if(w.location.origin!=='https://ootd.web.id')return false;try{if(w.localStorage.getItem('ootd-traffic-optout-v1')==='1')return false;}catch{}return w.navigator.doNotTrack!=='1'&&w.navigator.doNotTrack!=='yes'&&w.navigator.globalPrivacyControl!==true;}
 if(!permitted())return;
 w.dataLayer=w.dataLayer||[];w.gtag=w.gtag||function(){w.dataLayer.push(arguments);};w.gtag('js',new Date());w.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
 var started=false;function load(){if(started)return;started=true;w.removeEventListener('pointerdown',load,true);w.removeEventListener('keydown',load,true);w.removeEventListener('load',afterLoad);if(!permitted())return;var s=d.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtm.js?id=GTM-NHL978LL';d.head.appendChild(s);
 var rum=d.createElement('script');rum.async=true;rum.src='https://static.cloudflareinsights.com/beacon.min.js';rum.dataset.cfBeacon=JSON.stringify({token:'3d31bb410f894ffeb10b2efe8e786547',r:1,spa:false,send:{to:w.location.origin+'/cdn-cgi/rum'}});d.head.appendChild(rum);}
 function afterLoad(){if(typeof w.requestIdleCallback==='function')w.requestIdleCallback(load,{timeout:500});else w.setTimeout(load,200);}
 w.addEventListener('pointerdown',load,{capture:true,once:true,passive:true});w.addEventListener('keydown',load,{capture:true,once:true});
 if(d.readyState==='complete')afterLoad();else w.addEventListener('load',afterLoad,{once:true});
 w.setTimeout(load,2500);
})(window,document);\n`;
