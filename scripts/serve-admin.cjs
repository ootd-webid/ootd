const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=fs.existsSync(path.join(__dirname,'index.html'))?__dirname:path.resolve('out/admin-private');
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src https://iwpnvfoyjxhgaiegnaza.supabase.co; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"};
const server=http.createServer((req,res)=>{
 if(req.headers.host!=='127.0.0.1:4173'||!['GET','HEAD'].includes(req.method)){res.writeHead(403,headers);res.end();return;}
 const pathname=new URL(req.url,'http://127.0.0.1:4173').pathname;
 if(pathname!=='/'&&pathname!=='/index.html'&&pathname!=='/theme-init.js'&&!/^\/assets\/[a-zA-Z0-9_-]+\.(js|css)$/.test(pathname)){res.writeHead(404,headers);res.end();return;}
 const file=path.join(root,pathname==='/'?'index.html':pathname.slice(1));
 if(!fs.existsSync(file)){res.writeHead(404,headers);res.end();return;}
 res.writeHead(200,{...headers,'Content-Type':file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/html; charset=utf-8'});
 if(req.method==='HEAD')res.end();else fs.createReadStream(file).pipe(res);
});
server.listen(4173,'127.0.0.1',()=>console.log('OOTD admin: http://127.0.0.1:4173 (local only)'));
