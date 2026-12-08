import {readFile,writeFile} from 'node:fs/promises';
import sharp from 'sharp';
// Primary OO/TD monogram and identity assets shared by both hosts.
export async function buildIcons(out,{studio=false}={}){
 const svg=await readFile(studio?'app/studio-icon.svg':'app/icon.svg');
 const background=studio?'#1D2421':'#F7F5F0';
 await writeFile(out+'/favicon.svg',svg);
 const png=await sharp(svg).resize(48,48).png().toBuffer();
 await writeFile(out+'/favicon-48.png',png);
 await writeFile(out+'/favicon-96.png',await sharp(svg).resize(96,96).png().toBuffer());
 await writeFile(out+'/apple-touch-icon.png',await sharp(svg).resize(180,180).png().toBuffer());
 for(const size of [192,512])await writeFile(out+'/app-icon-'+size+'.png',await sharp(svg).resize(size,size).png().toBuffer());
 await writeFile(out+'/brand-logo.png',await sharp(studio?svg:await readFile('app/brand-logo.svg')).resize(512,512).png().toBuffer());
 await writeFile(out+'/brand-social.png',await sharp(await readFile('app/brand-social.svg')).png().toBuffer());
 await writeFile(out+'/icon-maskable-512.png',await sharp(await readFile(studio?'app/studio-icon-maskable.svg':'app/icon-maskable.svg')).resize(512,512).png().toBuffer());
 await writeFile(out+'/manifest.webmanifest',JSON.stringify({id:'/',name:studio?'OOTD Studio':'OOTD',short_name:studio?'Studio':'OOTD',description:studio?'Studio pengelolaan OOTD.':'Kurasi modest fashion dan inspirasi gaya sehari-hari. Wear Your Values.',lang:'id',start_url:'/',scope:'/',display:'standalone',display_override:['standalone'],background_color:background,theme_color:background,icons:[...[192,512].map(size=>({src:'app-icon-'+size+'.png?v=2',sizes:size+'x'+size,type:'image/png',purpose:'any'})),{src:'icon-maskable-512.png?v=2',sizes:'512x512',type:'image/png',purpose:'maskable'}]}));
 const icoPng=await sharp(svg).resize(32,32).png().toBuffer();
 const header=Buffer.alloc(22);
 header.writeUInt16LE(1,2);header.writeUInt16LE(1,4);
 header[6]=32;header[7]=32;header.writeUInt16LE(1,10);header.writeUInt16LE(32,12);
 header.writeUInt32LE(icoPng.length,14);header.writeUInt32LE(22,18);
 await writeFile(out+'/favicon.ico',Buffer.concat([header,icoPng]));
}
export function iconLinks(prefix='./',{studio=false}={}){
 if(!studio)return '<link rel="icon" type="image/png" sizes="96x96" href="'+prefix+'favicon-96.png"><link rel="apple-touch-icon" sizes="180x180" href="'+prefix+'apple-touch-icon.png">';
 return '<link rel="icon" type="image/png" sizes="96x96" href="'+prefix+'favicon-96.png"><link rel="icon" href="'+prefix+'favicon.ico" sizes="32x32"><link rel="icon" type="image/png" sizes="48x48" href="'+prefix+'favicon-48.png"><link rel="icon" type="image/svg+xml" sizes="any" href="'+prefix+'favicon.svg"><link rel="apple-touch-icon" sizes="180x180" href="'+prefix+'apple-touch-icon.png">';
}
