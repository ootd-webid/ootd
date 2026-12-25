// Conservative, deterministic guard for minimal reference edits. Not a semantic visual judge.
// Reject geometric changes, major color/texture changes and localized discrepancies.
type Bitmap={width:number;height:number;bitmap:Uint8Array|Uint8ClampedArray};
export function minimalEdit(reference:Bitmap,result:Bitmap){
 if(reference.width!==1024||reference.height!==1024||result.width!==1024||result.height!==1024)return {pass:false,reason:'dimensions'};
 if(reference.bitmap.length!==1024*1024*4||result.bitmap.length!==1024*1024*4)return {pass:false,reason:'invalid_bitmap'};
 // Transparent or partially transparent output can hide altered pixels during compositing.
 for(let i=3;i<result.bitmap.length;i+=4)if(result.bitmap[i]!==255)return {pass:false,reason:'non_opaque_output'};
 const size=1024,step=4,regions=new Float64Array(64),counts=new Uint32Array(64);
 let sum=0,n=0,large=0,central=0,centralN=0,edgeSum=0,edgeError=0;
 const luma=(b:Bitmap['bitmap'],i:number)=>(54*b[i]+183*b[i+1]+19*b[i+2])/256;
 for(let y=0;y<size;y+=step)for(let x=0;x<size;x+=step){
  const i=(y*size+x)*4,a=reference.bitmap,b=result.bitmap;
  const d=(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]))/3;
  const region=Math.floor(y/128)*8+Math.floor(x/128);
  regions[region]+=d;counts[region]++;sum+=d;n++;if(d>35)large++;
  if(x>=128&&x<896&&y>=128&&y<896){central+=d;centralN++;}
  for(const k of [x+step<size?i+step*4:-1,y+step<size?i+step*size*4:-1]){
   if(k<0)continue;
   const e=luma(a,k)-luma(a,i),f=luma(b,k)-luma(b,i);
   if(Math.abs(e)>=12){edgeSum+=Math.abs(e);edgeError+=Math.abs(e-f);}
  }
 }
 const mean=sum/n,center=central/centralN,maxTile=Math.max(...regions.map((v,i)=>v/counts[i])),largeFraction=large/n,edgeRatio=edgeSum?edgeError/edgeSum:1;
 const checks={color:mean<=9&&center<=7,local:maxTile<=18,large:largeFraction<=0.035,texture:edgeRatio<=0.32&&edgeSum>1000};
 const pass=Object.values(checks).every(Boolean);
 return {pass,reason:pass?'minimal_edit':'visual_review_required',mean,center,maxTile,largeFraction,edgeRatio,checks};
}
