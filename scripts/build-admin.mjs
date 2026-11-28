import {build} from 'esbuild';
import {mkdir,writeFile,readFile,cp,rm} from 'node:fs/promises';
const demo=process.argv.includes('--demo');
const config=demo?{url:'',publishableKey:''}:JSON.parse(await readFile('config/public-project.json','utf8'));
if(!demo&&(config.url!=='https://iwpnvfoyjxhgaiegnaza.supabase.co'||!config.publishableKey.startsWith('sb_publishable_')))throw Error('Invalid public project config');
const online=demo||process.argv.includes('--online');
const out=demo?'out/admin-demo':online?'out/admin-online':'out/admin-private';
const prefix=demo?'/admin-demo/':online?'/admin/':'./';
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
const result=await build({entryPoints:['admin-client/main.tsx'],bundle:true,minify:true,jsx:'automatic',platform:'browser',format:'esm',target:'es2022',outdir:out,entryNames:'assets/[name]-[hash]',metafile:true,define:{'process.env.NODE_ENV':JSON.stringify('production'),'process.env.NEXT_PUBLIC_OOTD_ADMIN_DEMO':JSON.stringify(demo?'1':'0'),'process.env.NEXT_PUBLIC_OOTD_ADMIN_ONLINE':JSON.stringify(online?'1':'0'),'process.env.NEXT_PUBLIC_SUPABASE_URL':JSON.stringify(config.url),'process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':JSON.stringify(config.publishableKey)},plugins:[...(demo?[{name:'demo-auth-isolation',setup(b){b.onResolve({filter:/^\.\/auth$/},()=>({path:process.cwd()+'/admin-client/demo-auth.ts'}));}}]:[]),{name:'local-link',setup(b){b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'local-link'}));b.onLoad({filter:/.*/,namespace:'local-link'},()=>({loader:'tsx',resolveDir:process.cwd(),contents:'export default function Link(props: React.ComponentProps<"a">){return <a {...props}/>;}'}));}}]});
const outputs=Object.keys(result.metafile.outputs),js=outputs.find(x=>x.endsWith('.js')),css=outputs.find(x=>x.endsWith('.css'));
if(demo&&js&&/sb_publishable_|iwpnvfoyjxhgaiegnaza\.supabase\.co/.test(await readFile(js,'utf8')))throw Error('Demo must not contain live credentials or project URL');
if(!js||!css||/sb_secret_[A-Za-z0-9_-]+/.test(await readFile(js,'utf8')))throw Error('Invalid browser bundle');
await writeFile(out+'/index.html','<!doctype html><html lang="id" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>OOTD — '+(demo?'Demo administrator':'Admin privat')+'</title><script src="'+prefix+'theme-init.js"></script><link rel="stylesheet" href="'+prefix+css.slice(out.length+1)+'"></head><body><a href="#main-content" class="skip-link">Lewati ke konten utama</a><div id="root"></div><script type="module" src="'+prefix+js.slice(out.length+1)+'"></script></body></html>');
await writeFile(out+'/theme-init.js',"try{document.documentElement.dataset.theme=localStorage.getItem('ootd-theme')==='dark'?'dark':'light'}catch{}");
if(!online){
await cp('scripts/serve-admin.cjs',out+'/server.cjs');
await cp('scripts/admin-launch.cmd',out+'/Buka-Admin.cmd');
await cp('scripts/admin-quickstart.txt',out+'/PETUNJUK.txt');
}
console.log('Admin build ready:',out);
