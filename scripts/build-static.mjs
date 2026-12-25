import {build} from 'esbuild';
import {themeInit} from '../lib/theme-bootstrap.mjs';
import {googleTag} from '../lib/google-tag-bootstrap.mjs';
import {mkdir,writeFile,rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {buildIcons,iconLinks} from './build-icons.mjs';
const connected=process.argv.includes('--connected');
const out=process.argv.includes('--cloudflare')?'out/catalog-cloudflare':connected?'out/catalog-preview':'out/static-preview';
await rm(out,{recursive:true,force:true});
await mkdir(out,{recursive:true});
const config=connected?JSON.parse(readFileSync('config/public-project.json','utf8')):{};
const url=connected?config.url:process.env.NEXT_PUBLIC_SUPABASE_URL||'';
const key=connected?config.publishableKey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'';
const edge=connected?url+'/functions/v1/ootd-public':'';
if(key&&!key.startsWith('sb_publishable_'))throw Error('Use a public publishable key, never a secret key.');
if(url&&url!=='https://iwpnvfoyjxhgaiegnaza.supabase.co')throw Error('Unexpected Supabase project');
const result=await build({entryPoints:['static/main.tsx'],bundle:true,minify:true,jsx:'automatic',platform:'browser',format:'esm',splitting:true,chunkNames:'assets/chunk-[hash]',target:'es2022',outdir:out,entryNames:'assets/[name]-[hash]',metafile:true,define:{'process.env.NODE_ENV':JSON.stringify('production'),'process.env.NEXT_PUBLIC_OOTD_CLOUDFLARE':JSON.stringify(process.argv.includes('--cloudflare')?'1':'0'),'process.env.NEXT_PUBLIC_OOTD_EDGE_URL':JSON.stringify(edge),'process.env.NEXT_PUBLIC_SUPABASE_URL':JSON.stringify(url),'process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':JSON.stringify(key)}});
if(Object.keys(result.metafile.inputs).some(path=>/(?:^|\/)node_modules\/next\//.test(path)))throw Error('Production browser bundle must not depend on Next.js');
const outputs=Object.keys(result.metafile.outputs);
const js=outputs.find(x=>result.metafile.outputs[x].entryPoint==='static/main.tsx'&&x.endsWith('.js')),css=outputs.find(x=>x.endsWith('.css'));
if(!js||!css)throw Error('Missing static assets');
const initial=new Set();function collect(file){if(initial.has(file)||!file.endsWith('.js')||!result.metafile.outputs[file])return;initial.add(file);for(const i of result.metafile.outputs[file].imports)if(!i.external&&i.kind!=='dynamic-import')collect(i.path);}
collect(js);const modulePreloads=[...initial].filter(file=>file!==js).map(file=>'<link rel="modulepreload" href="./'+file.slice(out.length+1)+'">').join('');
const initialBytes=[...initial].reduce((sum,file)=>sum+gzipSync(readFileSync(file)).length,0);
console.log('Initial storefront JavaScript (gzip):',initialBytes,'bytes');
for(const file of initial)for(const input of Object.keys(result.metafile.outputs[file].inputs))if(/(?:^|\/)components\/product-(?:details|video)\.tsx$/.test(input))throw Error('Optional product detail/video code entered the initial bundle: '+input);
if(initialBytes>160*1024)throw Error('Initial storefront JavaScript exceeds 160 KiB gzip budget');
if(outputs.filter(x=>x.endsWith('.js')).some(x=>/sb_secret_[A-Za-z0-9_-]+/.test(readFileSync(x,'utf8'))))throw Error('Secret key detected in browser bundle');
// Expose only a validated public commit identity, not build environment values.
// A source export without Git simply has no release marker.
let revision='';
try{const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();if(/^[a-f0-9]{40}$/.test(head))revision=head;}catch{}
const releaseMeta=revision?'<meta name="ootd-build-revision" content="'+revision+'">':'';
const html='<!doctype html><html lang="id" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow">'+releaseMeta+(process.argv.includes('--cloudflare')?'<meta name="p:domain_verify" content="025099fd02a9b3f7c6c60e808d3f4e41"/>':'')+(url?'<link rel="preconnect" href="'+url+'" crossorigin>':'')+iconLinks(process.argv.includes('--cloudflare')?'/':'./')+'<link rel="manifest" href="./manifest.webmanifest"><meta name="theme-color" content="#F7F5F0"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="OOTD">'+modulePreloads+'<title>Outfit Of The Deen | Fashion Muslim &amp; Muslimah</title><script src="./theme-init.js"></script><link rel="stylesheet" href="./'+css.slice(out.length+1)+'"></head><body><a href="#main-content" class="skip-link">Lewati ke konten utama</a><div id="root"></div><script type="module" src="./'+js.slice(out.length+1)+'"></script></body></html>';
// Load the production Google container from a same-origin script, without inline CSP exceptions.
await writeFile(out+'/theme-init.js',themeInit+(process.argv.includes('--cloudflare')?googleTag:''));
await buildIcons(out);
await writeFile(out+'/index.html',html);
await writeFile(out+'/.nojekyll','');
console.log('Static preview ready:',out);
