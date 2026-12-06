const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=fs.existsSync(path.join(__dirname,'index.html'))?__dirname:path.resolve('out/admin-private');
const iconTypes={'/favicon.svg':'image/svg+xml','/favicon.ico':'image/x-icon','/favicon-48.png':'image/png','/favicon-96.png':'image/png','/apple-touch-icon.png':'image/png'};
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src https://iwpnvfoyjxhgaiegnaza.supabase.co https://iwpnvfoyjxhgaiegnaza.storage.supabase.co; media-src https://iwpnvfoyjxhgaiegnaza.supabase.co blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"};
const {spawn}=require('node:child_process');
if(Number(process.versions.node.split('.')[0])<22){console.error('Node.js 22+ diperlukan.');process.exit(1);}
const server=http.createServer((req,res)=>{
 if(req.headers.host!=='127.0.0.1:4173'||!['GET','HEAD'].includes(req.method)){res.writeHead(403,headers);res.end();return;}
 let pathname;try{pathname=new URL(req.url,'http://127.0.0.1:4173').pathname;}catch{res.writeHead(400,headers);res.end();return;}
 if(pathname!=='/'&&pathname!=='/index.html'&&pathname!=='/theme-init.js'&&!Object.hasOwn(iconTypes,pathname)&&!/^\/assets\/[a-zA-Z0-9_-]+\.(js|css)$/.test(pathname)){res.writeHead(404,headers);res.end();return;}
 const file=path.join(root,pathname==='/'?'index.html':pathname.slice(1));
 if(!fs.existsSync(file)){res.writeHead(404,headers);res.end();return;}
 res.writeHead(200,{...headers,'Content-Type':iconTypes[pathname]||(file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8')});
 if(req.method==='HEAD')res.end();else fs.createReadStream(file).pipe(res);
});
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'Port 4173 sedang dipakai. Tutup instance OOTD lama atau periksa aplikasi lain.':'Server admin gagal dijalankan. '+error.code);process.exitCode=1;});
server.listen(4173,'127.0.0.1',()=>{
 const address='http://127.0.0.1:4173';console.log('OOTD admin: '+address+' (local only)');
 if(process.argv.includes('--open')){
  const command=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open';
  const child=spawn(command,[address],{stdio:'ignore',detached:true});
  child.on('error',()=>console.log('Buka '+address+' secara manual.'));child.unref();
 }
});
