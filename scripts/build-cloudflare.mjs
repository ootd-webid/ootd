import {execFileSync} from 'node:child_process';
import {cp,mkdir,rm,readFile,writeFile} from 'node:fs/promises';
const out='out/cloudflare';
execFileSync(process.execPath,['scripts/build-static.mjs','--connected','--cloudflare'],{stdio:'inherit'});
execFileSync(process.execPath,['scripts/build-admin.mjs','--online'],{stdio:'inherit'});
await rm(out,{recursive:true,force:true});
await mkdir(out+'/admin',{recursive:true});
for(const name of ['assets','index.html','theme-init.js']){
 await cp('out/catalog-cloudflare/'+name,out+'/'+name,{recursive:true});
 await cp('out/admin-online/'+name,out+'/admin/'+name,{recursive:true});
}
for(const name of ['favicon.svg','favicon.ico','favicon-48.png','favicon-96.png','apple-touch-icon.png','app-icon-192.png','app-icon-512.png','icon-maskable-512.png','brand-logo.png','brand-social.png','manifest.webmanifest']){await cp('out/catalog-cloudflare/'+name,out+'/'+name);await cp('out/admin-online/'+name,out+'/admin/'+name);}
await writeFile(out+'/journal-theme.css',(await Promise.all(['app/styles/tokens.css','app/styles/base.css','app/styles/storefront.css'].map(path=>readFile(path,'utf8')))).join('\n'));
await cp('static/journal-theme.js',out+'/journal-theme.js');
const publicHtml=await readFile(out+'/index.html','utf8');
if(!publicHtml.split('</head>')[0].includes('<meta name="p:domain_verify" content="025099fd02a9b3f7c6c60e808d3f4e41"/>')||(publicHtml.match(/name="p:domain_verify"/g)||[]).length!==1)throw Error('Pinterest domain verification tag missing or duplicated');
const html=await readFile(out+'/admin/index.html','utf8');
if(html.includes('p:domain_verify'))throw Error('Pinterest domain verification must remain on the public storefront');
if(!html.includes('/admin/assets/')||!html.includes('/admin/theme-init.js'))throw Error('Admin asset paths invalid');
// Studio and storefront ship as one Worker release. Reuse the validated public commit marker.
const release=publicHtml.match(/<meta name="ootd-build-revision" content="([a-f0-9]{40})">/);
if(release){
 if(html.includes('name="ootd-build-revision"')||!html.includes('</head>'))throw Error('Invalid Studio release metadata');
 await writeFile(out+'/admin/index.html',html.replace('</head>',()=>release[0]+'</head>'));
}

await writeFile(out+'/robots.txt','User-agent: *\nDisallow: /admin\nDisallow: /adminlogin\nSitemap: https://ootd.web.id/sitemap.xml\nSitemap: https://ootd.web.id/journal/sitemap.xml\n');
execFileSync(process.execPath,['--import','tsx','scripts/build-site-info.tsx',out],{stdio:'inherit'});
// A live fetch failure must not prevent the storefront from building.
try{execFileSync(process.execPath,['--import','tsx','scripts/build-seo-snapshot.ts',out],{stdio:'inherit'});}catch{console.warn('SEO snapshot unavailable; dynamic sitemap retained');}
console.log('Cloudflare assets ready:',out);
