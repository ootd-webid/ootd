import {italiana, abel} from './watermark-fonts.ts';

type BitmapImage={
 width:number;
 height:number;
 bitmap:Uint8Array|Uint8ClampedArray;
 resize(width:number,height:number):unknown;
};

type TextStyle={font:Uint8Array;size:number;color:number};
const size=1024;
const inset=42;
const markWidth=340;
const markHeight=120;

function luminance(bitmap:BitmapImage['bitmap'],i:number){
 return (bitmap[i]*54+bitmap[i+1]*183+bitmap[i+2]*19)/256;
}

function stats(image:BitmapImage,x:number,y:number){
 let sum=0,squares=0,count=0;
 for(let row=y;row<y+markHeight;row+=4)for(let col=x;col<x+markWidth;col+=4){
  const value=luminance(image.bitmap,(row*size+col)*4);
  sum+=value;squares+=value*value;count++;
 }
 const mean=sum/count;
 return {x,y,mean,variance:squares/count-mean*mean};
}

export async function brandLookbook<T extends BitmapImage>(photo:T,render:(text:string,style:TextStyle)=>Promise<T>,overlay:(image:T,label:T,x:number,y:number)=>void){
 if(photo.width!==size||photo.height!==size)throw Error('watermark_dimensions');
 const left=stats(photo,inset,size-inset-markHeight);
 const right=stats(photo,size-inset-markWidth,size-inset-markHeight);
 const corner=right.variance+120<left.variance?right:left;
 const light=corner.mean>=126;
 const labels=[
  ['OOTD · Outfit Of The Deen',{font:italiana,size:30,color:light?0x251f19ff:0xfff9efff}],
  ['Wear Your Values',{font:abel,size:22,color:light?0x42382eff:0xffeddeff}],
  ['ootd.web.id',{font:abel,size:19,color:light?0x42382eff:0xffeddeff}],
 ] as const;
 const rendered=await Promise.all(labels.map(([text,style])=>render(text,style)));
 const rowTop=[8,55,87];
 for(const [i,label] of rendered.entries()){
  const x=corner===right?corner.x+markWidth-label.width:corner.x;
  overlay(photo,label,x,corner.y+rowTop[i]);
 }
 return photo;
}

export function squareReference<T extends BitmapImage>(photo:T,create:(width:number,height:number)=>T){
 if(photo.width===1024&&photo.height===1024)return photo;
 const image=create(1024,1024);
 const left=Math.floor((image.width-photo.width)/2),top=Math.floor((image.height-photo.height)/2);
 for(let y=0;y<1024;y++)for(let x=0;x<1024;x++){
  const target=(y*1024+x)*4;
  if(x>=left&&x<left+photo.width&&y>=top&&y<top+photo.height){
   const source=((y-top)*photo.width+x-left)*4;
   image.bitmap.set(photo.bitmap.subarray(source,source+4),target);
  }else image.bitmap.set([245,242,236,255],target);
 }
 return image;
}

