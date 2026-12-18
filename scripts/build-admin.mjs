import {build} from 'esbuild';
import {themeInit} from '../lib/theme-bootstrap.mjs';
import {buildIcons,iconLinks} from './build-icons.mjs';
import {mkdir,writeFile,readFile,cp,rm} from 'node:fs/promises';
const config=JSON.parse(await readFile('config/public-project.json','utf8'));
if(config.url!=='https://iwpnvfoyjxhgaiegnaza.supabase.co'||!config.publishableKey.startsWith('sb_publishable_'))throw Error('Invalid public project config');
const online=process.argv.includes('--online');
const out=online?'out/admin-online':'out/admin-private';
const prefix=online?'/admin/':'./';
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
const result=await build({entryPoints:['admin-client/main.tsx'],bundle:true,minify:true,jsx:'automatic',platform:'browser',format:'esm',splitting:true,target:'es2022',outdir:out,entryNames:'assets/[name]-[hash]',chunkNames:'assets/chunk-[hash]',metafile:true,define:{'process.env.NODE_ENV':JSON.stringify('production'),'process.env.NEXT_PUBLIC_OOTD_ADMIN_ONLINE':JSON.stringify(online?'1':'0'),'process.env.NEXT_PUBLIC_SUPABASE_URL':JSON.stringify(config.url),'process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':JSON.stringify(config.publishableKey)}});
if(Object.keys(result.metafile.inputs).some(path=>/(?:^|\/)node_modules\/next\//.test(path)))throw Error('Production browser bundle must not depend on Next.js');
const outputs=Object.keys(result.metafile.outputs),js=outputs.find(x=>x.endsWith('.js')&&result.metafile.outputs[x].entryPoint==='admin-client/main.tsx'),css=js&&result.metafile.outputs[js].cssBundle;
if(!js||!css)throw Error('Invalid browser bundle');
for(const output of outputs.filter(x=>x.endsWith('.js')))if(/sb_secret_[A-Za-z0-9_-]+/.test(await readFile(output,'utf8')))throw Error('Invalid browser bundle');
await buildIcons(out,{studio:true});
// Ship the unmodified encoder license and exact source attribution alongside the lazy chunk.
await mkdir(out+'/licenses',{recursive:true});
await cp('node_modules/@breezystack/lamejs/LICENSE',out+'/licenses/lamejs-LICENSE.txt');
await writeFile(out+'/licenses/lamejs-NOTICE.txt','LAME JS / @breezystack/lamejs 1.2.7 — LGPL-3.0. Original author Alex Zhukov. Source: https://github.com/shijinyu/lamejs and exact package: https://registry.npmjs.org/@breezystack/lamejs/-/lamejs-1.2.7.tgz. The encoder is a separately loaded chunk; source and replacement instructions are available from the upstream project.\\n');
await writeFile(out+'/index.html','<!doctype html><html lang="id" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">'+iconLinks(online?'/':'./',{studio:true})+(online?'<link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#1D2421"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Studio">':'')+'<title>OOTD — '+(online?'Studio':'Studio privat')+'</title><script src="'+prefix+'theme-init.js"></script><link rel="stylesheet" href="'+prefix+css.slice(out.length+1)+'"></head><body><a href="#main-content" class="skip-link">Lewati ke konten utama</a><div id="root"></div><script type="module" src="'+prefix+js.slice(out.length+1)+'"></script></body></html>');
await writeFile(out+'/theme-init.js',themeInit);
if(!online){
await cp('scripts/serve-admin.cjs',out+'/server.cjs');
await cp('scripts/admin-launch.cmd',out+'/Buka-Admin.cmd');
await cp('scripts/admin-quickstart.txt',out+'/PETUNJUK.txt');
}
console.log('Admin build ready:',out);
