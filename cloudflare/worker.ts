import {thumbnail} from './thumbnail';
type Env={ADMIN_DEMO_ENABLED?:string;ASSETS:{fetch(request:Request):Promise<Response>}};
const apex='ootd.web.id',studio='studio.ootd.web.id',preview='ootd.ootd-web-id.workers.dev';
const project='https://iwpnvfoyjxhgaiegnaza.supabase.co';
const assetPattern=/^\/(?:admin\/)?assets\/[a-zA-Z0-9_-]+\.(?:js|css)$/;
function secure(response:Response,admin:boolean,asset:boolean,demo=false,media=false){
 const headers=new Headers(response.headers);
 headers.set('X-Content-Type-Options','nosniff');
 headers.set('X-Frame-Options','DENY');
 headers.set('Referrer-Policy','strict-origin-when-cross-origin');
 headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=()');
 headers.set('Cross-Origin-Opener-Policy','same-origin');
 headers.set('Strict-Transport-Security','max-age=15552000');
 headers.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'"+(admin?"":" 'unsafe-inline'")+"; img-src 'self' data: blob: "+(demo?"":project)+"; connect-src "+(demo?"'none'":project)+"; media-src "+(demo?"blob:":project+" blob:")+"; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
 headers.set('Cache-Control',media&&response.ok?(response.headers.get('Cache-Control')||'no-store'):asset&&response.ok?'public, max-age=31536000, immutable':'no-store');
 if(admin)headers.set('X-Robots-Tag','noindex, nofollow');
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
export default {async fetch(request:Request,env:Env,ctx?:{waitUntil(promise:Promise<unknown>):void}):Promise<Response>{
 const u=new URL(request.url),studioHost=u.hostname===studio,demo=/^\/admin-demo(?:\/|$)/.test(u.pathname),admin=studioHost||demo||/^\/admin(?:login)?(?:\/|$)/.test(u.pathname);
 const plain=(status:number,body:string)=>secure(new Response(request.method==='HEAD'?null:body,{status,headers:{'Content-Type':'text/plain; charset=utf-8'}}),admin,false,demo);
 if(u.hostname!==apex&&u.hostname!=='www.'+apex&&u.hostname!==preview&&!studioHost)return plain(404,'Host tidak ditemukan');
 if(!['GET','HEAD'].includes(request.method))return plain(405,'Metode tidak diizinkan');
 if(u.hostname==='www.'+apex||u.protocol!=='https:'){
  u.protocol='https:';if(u.hostname==='www.'+apex)u.hostname=apex;
  return secure(new Response(null,{status:301,headers:{Location:u.href}}),admin,false,demo);
 }
 if(demo)return plain(404,'Halaman tidak ditemukan');
 const thumb=/^\/thumb\/([0-9a-f-]{36})$/i.exec(u.pathname);
 if(thumb&&u.hostname===apex&&!u.search)return secure(await thumbnail(request,thumb[1],ctx),false,false,false,true);
 let path=u.pathname;
 if(studioHost){
  if(path==='/robots.txt')return plain(200,'User-agent: *\nDisallow: /\n');
  if(path==='/'||/^\/admin(?:login)?\/?$/.test(path)||/^\/admin\/(ringkasan|produk|outfit-set|kategori|pengaturan)\/?$/.test(path))path='/admin/index.html';
  else if(!/^\/admin\/assets\/[a-zA-Z0-9_-]+\.(?:js|css)$/.test(path)&&path!=='/admin/theme-init.js')return plain(404,'Halaman tidak ditemukan');
 }else if(path==='/adminlogin'||path==='/adminlogin/'||path==='/admin'||path==='/admin/'||/^\/admin\/(ringkasan|produk|outfit-set|kategori|pengaturan)\/?$/.test(path))path='/admin/index.html';
 else if(path==='/')path='/index.html';
 else if(path==='/robots.txt')return plain(200,'User-agent: *\nDisallow: /admin\nDisallow: /adminlogin\n');
 else if(!assetPattern.test(path)&&!['/theme-init.js','/admin/theme-init.js'].includes(path))return plain(404,'Halaman tidak ditemukan');
 const assetUrl=new URL(path,u.origin);
 const response=await env.ASSETS.fetch(new Request(assetUrl,{method:request.method}));
 return secure(response,admin,assetPattern.test(path),demo);
}};
