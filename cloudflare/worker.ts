import {contact,type ContactEnv} from './contact';
import {thumbnail} from './thumbnail';
import {studioVideoUpload} from './studio-video-upload';
import {journalResponse} from './journal';
import {catalog} from './catalog';
import type {SeoCatalog} from './seo-render';
import {sitemap,publicMetadata,validSlug,sitemapSnapshot} from './seo';
type Env=ContactEnv&{ASSETS:{fetch(request:Request):Promise<Response>}};
const apex='ootd.web.id',studio='studio.ootd.web.id',preview='ootd.ootd-web-id.workers.dev';
const project='https://iwpnvfoyjxhgaiegnaza.supabase.co';
const projectStorage='https://iwpnvfoyjxhgaiegnaza.storage.supabase.co';
const iconTypes:Record<string,string>={'/favicon.svg':'image/svg+xml','/favicon.ico':'image/x-icon','/favicon-48.png':'image/png','/favicon-96.png':'image/png','/apple-touch-icon.png':'image/png','/app-icon-192.png':'image/png','/app-icon-512.png':'image/png','/icon-maskable-512.png':'image/png','/brand-logo.png':'image/png','/brand-social.png':'image/png','/manifest.webmanifest':'application/manifest+json'};
const assetPattern=/^\/(?:admin\/)?assets\/[a-zA-Z0-9_-]+\.(?:js|css)$/;
function secure(response:Response,admin:boolean,asset:boolean,demo=false,media=false,publicHtml=false){
 const headers=new Headers(response.headers);
 const google=!admin&&!demo;
 const googleScripts=(google?' https://www.googletagmanager.com https://www.google-analytics.com':'')+(publicHtml?' https://static.cloudflareinsights.com/beacon.min.js':'');
 const googleRequests=google?' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com':'';
 headers.set('X-Content-Type-Options','nosniff');
 headers.set('X-Frame-Options','DENY');
 headers.set('Referrer-Policy','strict-origin-when-cross-origin');
 headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=()');
 headers.set('Cross-Origin-Opener-Policy','same-origin');
 headers.set('Strict-Transport-Security','max-age=15552000');
 headers.set('Content-Security-Policy', "default-src 'none'; script-src 'self'"+googleScripts+"; style-src 'self'"+(admin?"":" 'unsafe-inline'")+"; img-src 'self' data: blob: "+(demo?"":project)+(admin&&!demo?' https://ootd.web.id/thumb/':'')+googleRequests+"; connect-src "+(demo?"'none'":(admin?"'self' "+project+' '+projectStorage:"'self' "+project))+googleRequests+"; media-src "+(demo?"blob:":"'self' "+project+" "+projectStorage+" blob:")+"; font-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
 headers.set('Cache-Control',media&&(response.ok||response.status===304)?(response.headers.get('Cache-Control')||'no-store'):asset&&response.ok?'public, max-age=31536000, immutable':publicHtml||headers.get('Content-Type')?.includes('text/html')?'no-store, no-transform':'no-store');
 if(admin)headers.set('X-Robots-Tag','noindex, nofollow');
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
export default {async fetch(request:Request,env:Env,ctx?:{waitUntil(promise:Promise<unknown>):void}):Promise<Response>{
 const u=new URL(request.url),studioHost=u.hostname===studio,demo=/^\/admin-demo(?:\/|$)/.test(u.pathname),admin=studioHost||demo||/^\/admin(?:login)?(?:\/|$)/.test(u.pathname);
 const plain=(status:number,body:string)=>secure(new Response(request.method==='HEAD'?null:body,{status,headers:{'Content-Type':'text/plain; charset=utf-8'}}),admin,false,demo);
 if(u.hostname!==apex&&u.hostname!=='www.'+apex&&u.hostname!==preview&&!studioHost)return plain(404,'Host tidak ditemukan');
 if(studioHost&&u.protocol==='https:'&&u.pathname.startsWith('/api/studio/video-upload/'))return secure(await studioVideoUpload(request),true,false);
 if(u.hostname===apex&&u.protocol==='https:'&&u.pathname==='/api/contact')return secure(await contact(request,env),false,false);
 if(!['GET','HEAD'].includes(request.method))return plain(405,'Metode tidak diizinkan');
 if(u.hostname==='www.'+apex||u.protocol!=='https:'){
  u.protocol='https:';if(u.hostname==='www.'+apex)u.hostname=apex;
  return secure(new Response(null,{status:301,headers:{Location:u.href}}),admin,false,demo);
 }
 if(demo||(!studioHost&&admin))return plain(404,'Halaman tidak ditemukan');
 if(u.hostname===preview&&u.pathname==='/robots.txt')return plain(200,'User-agent: *\nDisallow: /\n');
 if(u.hostname===apex){if(u.pathname==='/index.html'){u.pathname='/';return secure(new Response(null,{status:301,headers:{Location:u.href}}),false,false);}const legacy=/^\/(produk|kategori|outfit)\/([^/]+)\/?$/.exec(u.pathname),info=/^\/(tentang|kebijakan-privasi|syarat-penggunaan|kontak)\/?$/.exec(u.pathname);if((legacy&&validSlug(legacy[2]))||info){u.pathname='/';for(const key of ['produk','outfit','halaman','kategori'])u.searchParams.delete(key);u.searchParams.set(legacy?legacy[1]:'halaman',legacy?legacy[2]:info![1]);return secure(new Response(null,{status:301,headers:{Location:u.href}}),false,false);}if(u.pathname==='/sitemap.xml'&&!u.search){const cache=(globalThis.caches as (CacheStorage&{default?:Cache})|undefined)?.default;let r=await sitemap(undefined,cache);if(!r.ok){try{const backup=await env.ASSETS.fetch(new Request(new URL('/seo-snapshot.json',u.origin)));r=await sitemapSnapshot(backup)??r;}catch{}}return secure(request.method==='HEAD'?new Response(null,{status:r.status,headers:r.headers}):r,false,false,false,true);}}
 if(u.hostname===apex&&(u.pathname==='/journal'||u.pathname.startsWith('/journal/')))return secure(await journalResponse(request),false,false,false,false,!u.pathname.endsWith('/sitemap.xml'));
 if(Object.hasOwn(iconTypes,u.pathname)){
  const iconPath=studioHost?'/admin'+u.pathname:u.pathname;
  const icon=await env.ASSETS.fetch(new Request(new URL(iconPath,u.origin),{method:request.method}));
  if(!icon.ok)return secure(icon,admin,false);
  const headers=new Headers(icon.headers);headers.set('Content-Type',iconTypes[u.pathname]);headers.set('Cache-Control',u.pathname==='/manifest.webmanifest'?'no-cache, must-revalidate':'public, max-age=3600, must-revalidate');
  return secure(new Response(icon.body,{status:icon.status,headers}),admin,false,false,true);
 }
 if(u.hostname===apex&&u.pathname==='/api/catalog')return secure(await catalog(request,ctx),false,false);
 const thumb=/^\/thumb\/([0-9a-f-]{36})$/i.exec(u.pathname);
 if(thumb&&u.hostname===apex&&(!u.search||u.search==='?size=full'))return secure(await thumbnail(request,thumb[1],ctx),false,false,false,true);
 let path=u.pathname;
 if(studioHost){
  if(path==='/robots.txt')return plain(200,'User-agent: *\nDisallow: /\n');
  if(path==='/'||path==='/integrasi/oauth/callback'||/^\/admin(?:login)?\/?$/.test(path)||/^\/admin\/(ringkasan|produk|kategori|pengaturan|analytics|journal)\/?$/.test(path))path='/admin/index.html';
  else if(!/^\/admin\/assets\/[a-zA-Z0-9_-]+\.(?:js|css)$/.test(path)&&path!=='/admin/theme-init.js')return plain(404,'Halaman tidak ditemukan');
 }else if(path==='/')path='/index.html';
 else if(path==='/robots.txt')return plain(200,'User-agent: *\nDisallow: /admin\nDisallow: /adminlogin\nSitemap: https://ootd.web.id/sitemap.xml\nSitemap: https://ootd.web.id/journal/sitemap.xml\n');
 else if(!/^\/assets\/[a-zA-Z0-9_-]+\.(?:js|css)$/.test(path)&&!['/theme-init.js','/journal-theme.css','/journal-theme.js'].includes(path))return plain(404,'Halaman tidak ditemukan');
 const assetUrl=new URL(path,u.origin);
 const response=await env.ASSETS.fetch(new Request(assetUrl,{method:request.method}));
 if(path==='/index.html'&&u.hostname===apex)return secure(await publicMetadata(response,u,request.method,undefined,async (slug,category)=>{
  // Reuse the same public 30s cache as the browser API; no additional private access.
  // A non-HTML test fixture is not a storefront document.
  const endpoint=new URL('/api/catalog',u.origin);if(slug)endpoint.searchParams.set('slug',slug);if(category)endpoint.searchParams.set('category',category);
  const r=await catalog(new Request(endpoint),ctx);if(!r.ok)throw Error('Public catalog unavailable');return await r.json() as SeoCatalog;
 },async page=>{
  const asset=await env.ASSETS.fetch(new Request(new URL('/_site-info/'+page+'.html',u.origin)));
  if(!asset.ok)return null;
  const html=await asset.text();
  return html.startsWith('<main id="main-content"')&&html.includes('data-ootd-prerender="true"')?html:null;
 }),false,false,false,false,true);
 if(u.hostname===preview){const headers=new Headers(response.headers);headers.set('X-Robots-Tag','noindex, nofollow');return secure(new Response(response.body,{status:response.status,headers}),false,assetPattern.test(path));}
 if(studioHost&&u.pathname==='/integrasi/oauth/callback'){
  const safe=secure(response,true,false);const headers=new Headers(safe.headers);headers.set('Referrer-Policy','no-referrer');return new Response(safe.body,{status:safe.status,headers});
 }
 return secure(response,admin,assetPattern.test(path),demo);
}};
