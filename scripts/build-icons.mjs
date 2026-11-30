import {readFile,writeFile} from 'node:fs/promises';
import sharp from 'sharp';
// One canonical, font-independent OOTD wordmark, shared by both hosts.
export async function buildIcons(out){
 const svg=await readFile('app/icon.svg');
 await writeFile(out+'/favicon.svg',svg);
 const png=await sharp(svg).resize(48,48).png().toBuffer();
 await writeFile(out+'/favicon-48.png',png);
 await writeFile(out+'/apple-touch-icon.png',await sharp(svg).resize(180,180).png().toBuffer());
 const icoPng=await sharp(svg).resize(32,32).png().toBuffer();
 const header=Buffer.alloc(22);
 header.writeUInt16LE(1,2);header.writeUInt16LE(1,4);
 header[6]=32;header[7]=32;header.writeUInt16LE(1,10);header.writeUInt16LE(32,12);
 header.writeUInt32LE(icoPng.length,14);header.writeUInt32LE(22,18);
 await writeFile(out+'/favicon.ico',Buffer.concat([header,icoPng]));
}
export function iconLinks(prefix='./'){
 return '<link rel="icon" href="'+prefix+'favicon.ico" sizes="32x32"><link rel="icon" type="image/png" sizes="48x48" href="'+prefix+'favicon-48.png"><link rel="icon" type="image/svg+xml" sizes="any" href="'+prefix+'favicon.svg"><link rel="apple-touch-icon" sizes="180x180" href="'+prefix+'apple-touch-icon.png">';
}
