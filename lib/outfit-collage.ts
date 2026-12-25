import type {Product} from './catalog-types';
import {resolvePhoto} from './public-edge';
import {catalogCdnPhoto} from '../components/catalog-image';
import {validSlug} from './seo-content';
import {readBoundedBody} from './bounded-body';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
type Row={p:Product;label:string};
function line(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,max:number){let s=text.replace(/\s+/g,' ').trim();while(s.length>1&&ctx.measureText(s).width>max)s=s.slice(0,-1);ctx.fillText(s===text?s:s.trimEnd()+'…',x,y,max);}
async function bitmap(p:Product){
 const id=p.product_images?.[0]?.id;if(!id||!uuid.test(id))return null;
 let source:string;
 try{source=catalogCdnPhoto('/foto/'+id+'?size=small')||await resolvePhoto('/foto/'+id+'?size=small');const r=await fetch(source,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)return null;const type=(r.headers.get('content-type')??'').split(';')[0];if(!['image/jpeg','image/png','image/webp'].includes(type))return null;const bytes=await readBoundedBody(r,2*1024*1024);if(!bytes)return null;return await createImageBitmap(new Blob([new Uint8Array(bytes)],{type}),{resizeWidth:360,resizeHeight:360,resizeQuality:'medium'});}catch{return null;}
}
export async function createOutfitCollage(rows:Row[],total:number){
 if(!rows.length||rows.length>6||rows.some(({p})=>!validSlug(p.slug)||p.status!=='active'||!Number.isSafeInteger(p.price)||p.price<=0)||total!==rows.reduce((n,r)=>n+r.p.price,0))throw Error('invalid outfit');
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;const ctx=canvas.getContext('2d');if(!ctx)throw Error('canvas unavailable');
 ctx.fillStyle='#F7F5F0';ctx.fillRect(0,0,1080,1350);ctx.fillStyle='#2F4A3C';ctx.font='bold 44px system-ui';ctx.fillText('OOTD',54,76);ctx.font='24px system-ui';ctx.fillText('Wear Your Values.',54,112);
 ctx.font='bold 32px system-ui';ctx.fillText('My Outfit',54,170);
 const cols=rows.length===1?1:2,w=cols===1?972:474,h=Math.min(320,Math.floor(1010/Math.ceil(rows.length/cols))),images=await Promise.all(rows.map(r=>bitmap(r.p)));
 let missing=0;
 try{for(let i=0;i<rows.length;i++){const x=54+(i%cols)*(w+24),y=200+Math.floor(i/cols)*(h+12),im=images[i],r=rows[i];ctx.fillStyle='#FFFFFF';ctx.fillRect(x,y,w,h);const area=h-90;if(im){const scale=Math.min((w-24)/im.width,(area-16)/im.height),iw=im.width*scale,ih=im.height*scale;ctx.drawImage(im,x+(w-iw)/2,y+(area-ih)/2,iw,ih);}else{missing++;ctx.fillStyle='#61766B';ctx.font='24px system-ui';ctx.fillText('Foto belum tersedia',x+20,y+area/2,w-40);}
 ctx.fillStyle='#2F4A3C';ctx.font='20px system-ui';line(ctx,r.label,x+18,y+h-62,w-36);ctx.font='bold 23px system-ui';line(ctx,r.p.name,x+18,y+h-34,w-36);ctx.font='19px system-ui';ctx.fillText('Rp'+r.p.price.toLocaleString('id-ID'),x+18,y+h-10,w-36);}
 }finally{images.forEach(im=>im?.close());}
 ctx.fillStyle='#2F4A3C';ctx.font='bold 30px system-ui';ctx.fillText('Total estimasi: Rp'+total.toLocaleString('id-ID'),54,1265,972);ctx.font='22px system-ui';ctx.fillText('ootd.web.id',54,1310);
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('export unavailable')),'image/png'));return {blob,missing};
}
