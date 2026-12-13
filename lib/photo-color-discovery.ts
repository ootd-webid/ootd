export const colorFamilies={
 hitam:['hitam','black'],putih:['putih','white','ivory'],abu:['abu','abu abu','grey','gray','silver'],
 cokelat:['cokelat','coklat','brown','tan','khaki','beige','cream','krem'],
 merah:['merah','red','maroon','burgundy','pink','dusty pink'],
 kuning:['kuning','yellow','mustard'],hijau:['hijau','green','olive','zaitun','sage','mint'],
 biru:['biru','blue','navy','baby blue','denim'],ungu:['ungu','purple','lavender','lilac'],oranye:['oranye','orange','jingga','terracotta']
} as const;
export type ColorFamily=keyof typeof colorFamilies;
export const colorNames:Record<ColorFamily,string>={hitam:'Hitam',putih:'Putih',abu:'Abu-abu',cokelat:'Cokelat / krem',merah:'Merah / pink',kuning:'Kuning',hijau:'Hijau',biru:'Biru',ungu:'Ungu',oranye:'Oranye'};
const normalize=(s:string)=>s.trim().toLowerCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ');
export function matchesPhotoColor(colors:string[],family:ColorFamily){
 const values:readonly string[]=colorFamilies[family]??[];
 return colors.some(c=>values.includes(normalize(c)));
}
export function pixelFamily(r:number,g:number,b:number):ColorFamily{
 const max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
 if(max<48)return 'hitam';
 if(delta<24||delta/max<0.13)return max>213?'putih':'abu';
 const h=((max===r?(g-b)/delta:max===g?2+(b-r)/delta:4+(r-g)/delta)*60+360)%360;
 if(h>=15&&h<55&&max<175)return 'cokelat';
 if(h>=30&&h<65&&delta/max<0.38)return 'cokelat';
 if(h<15||h>=330)return 'merah';
 if(h<43)return 'oranye';
 if(h<70)return 'kuning';
 if(h<165)return 'hijau';
 if(h<255)return 'biru';
 return 'ungu';
}
export function photoColorCandidates(data:Uint8ClampedArray):ColorFamily[]{
 const counts=new Map<ColorFamily,number>();let total=0;
 for(let i=0;i+3<data.length;i+=4){if(data[i+3]<224)continue;const color=pixelFamily(data[i],data[i+1],data[i+2]);counts.set(color,(counts.get(color)??0)+1);total++;}
 if(!total)return [];
 return [...counts].filter(([,n])=>n/total>=0.15).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,3).map(([color])=>color);
}
// No image, filename, pixel data or derived color is sent over the network or stored.
export async function inspectPhotoColors(file:File):Promise<ColorFamily[]>{
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size===0||file.size>8*1024*1024)throw Error('invalid_photo');
 const bitmap=await createImageBitmap(file,{resizeWidth:96,resizeHeight:96,resizeQuality:'low'});
 try{
  const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('canvas_unavailable');
  ctx.drawImage(bitmap,24,24,48,48,0,0,32,32);
  return photoColorCandidates(ctx.getImageData(0,0,32,32).data);
 }finally{bitmap.close();}
}
