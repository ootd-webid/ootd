import {execFileSync} from 'node:child_process';
import {cp,mkdir,rm,readFile,writeFile} from 'node:fs/promises';
const out='out/cloudflare';
execFileSync(process.execPath,['scripts/build-static.mjs','--connected'],{stdio:'inherit'});
execFileSync(process.execPath,['scripts/build-admin.mjs','--online'],{stdio:'inherit'});
execFileSync(process.execPath,['scripts/build-admin.mjs','--demo'],{stdio:'inherit'});
await rm(out,{recursive:true,force:true});
await mkdir(out+'/admin',{recursive:true});
await mkdir(out+'/admin-demo',{recursive:true});
for(const name of ['assets','index.html','theme-init.js']){
 await cp('out/catalog-preview/'+name,out+'/'+name,{recursive:true});
 await cp('out/admin-online/'+name,out+'/admin/'+name,{recursive:true});
 await cp('out/admin-demo/'+name,out+'/admin-demo/'+name,{recursive:true});
}
const html=await readFile(out+'/admin/index.html','utf8');
if(!html.includes('/admin/assets/')||!html.includes('/admin/theme-init.js'))throw Error('Admin asset paths invalid');
await writeFile(out+'/robots.txt','User-agent: *\nDisallow: /admin\nDisallow: /adminlogin\nDisallow: /admin-demo\n');
console.log('Cloudflare assets ready:',out);
