// Portrait layout with clear space for Instagram's top and bottom controls.
export const storyCTA='Selengkapnya, klik link di bio';
export type Face={resolution:number;glyphs:Record<string,{ha:number;o?:string}>};
export function storyLayout(title:string,excerpt:string,width:(s:string,size:number)=>number){
 const clean=(s:string)=>s.replace(/https?:\/\/\S+/gi,'').replace(/[“”]/g,'"').replace(/[‘’]/g,"'").replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();
 const wrap=(raw:string,size:number,max:number)=>{
  const words=clean(raw).split(' '),lines:string[]=[];
  let line='';
  for(const word of words){
   const next=line?line+' '+word:word;
   if(width(next,size)<=900){line=next;continue;}
   if(line)lines.push(line);
   line='';
   for(const char of word){if(width(line+char,size)>900){lines.push(line);line='';}line+=char;}
  }
  if(line)lines.push(line);
  if(!lines.length)throw Error('empty_story');
  if(lines.length>max){
   lines.length=max;
   let end=lines[max-1];
   while(end&&width(end+'...',size)>900)end=end.slice(0,-1);
   lines[max-1]=end.trimEnd()+'...';
  }
  return lines;
 };
 const heading=wrap(title,60,5),body=wrap(excerpt,37,8);
 const top=960-(heading.length*80+body.length*55+64)/2;
 return [
  {text:'OOTD',size:54,y:325},{text:'Wear Your Values.',size:25,y:379},
  {text:'J O U R N A L',size:26,y:Math.round(top-38)},
  ...heading.map((text,i)=>({text,size:60,y:Math.round(top+60+i*80)})),
  ...body.map((text,i)=>({text,size:37,y:Math.round(top+heading.length*80+92+i*55)})),
  {text:storyCTA,size:38,y:1584}
 ];
}

// Rasterize the bundled typeface outlines using even-odd scan lines, including letter counters.
export function renderStory(face:Face,title:string,excerpt:string){
 const width=1080,height=1920,pixels=new Uint8Array(width*height*4);
 const view=new Uint32Array(pixels.buffer);
 const color=(r:number,g:number,b:number)=>((255<<24)|(b<<16)|(g<<8)|r)>>>0;
 const cream=color(250,246,228),gold=color(221,199,149);
 for(let y=0;y<height;y++){
  const k=y/height;
  view.fill(color(50-29*k,89-37*k,73-30*k),y*width,(y+1)*width);
 }
 const glyph=(c:string)=>face.glyphs[c]??face.glyphs['?'];
 const measure=(text:string,size:number)=>Array.from(text).reduce((w,c)=>w+glyph(c).ha,0)*size/face.resolution;
 function paint(path:string,x:number,y:number,scale:number,ink:number){
  const tokens=path.trim().split(/\s+/),rows=new Map<number,number[]>();
  let i=0,px=0,py=0;
  const X=()=>x+Number(tokens[i++])*scale,Y=()=>y-Number(tokens[i++])*scale;
  function line(nx:number,ny:number){
   for(let j=Math.ceil(Math.min(py,ny)-0.5);j+0.5<Math.max(py,ny);j++){
    const row=rows.get(j)??[];
    row.push(px+(nx-px)*(j+0.5-py)/(ny-py));rows.set(j,row);
   }
   px=nx;py=ny;
  }
  while(i<tokens.length){
   const op=tokens[i++],ex=X(),ey=Y();
   if(op==='m'){px=ex;py=ey;}
   else if(op==='l')line(ex,ey);
   else if(op==='q'||op==='b'){
    const sx=px,sy=py,ax=X(),ay=Y(),bx=op==='b'?X():0,by=op==='b'?Y():0;
    for(let n=1;n<=10;n++){
     const t=n/10,u=1-t;
     const at=(s:number,a:number,b:number,e:number)=>op==='q'?u*u*s+2*u*t*a+t*t*e:u*u*u*s+3*u*u*t*a+3*u*t*t*b+t*t*t*e;
     line(at(sx,ax,bx,ex),at(sy,ay,by,ey));
    }
   }else throw Error('invalid_font');
  }
  for(const [j,row] of rows){
   row.sort((a,b)=>a-b);
   for(let n=1;n<row.length;n+=2)view.fill(ink,j*width+Math.round(row[n-1]),j*width+Math.round(row[n]));
  }
 }
 const layout=storyLayout(title,excerpt,measure);
 for(const y of [1500,1630])view.fill(gold,y*width+220,y*width+860);
 for(const item of layout){
  let x=(width-measure(item.text,item.size))/2;
  const scale=item.size/face.resolution;
  for(const char of item.text){
   const g=glyph(char);
   if(g.o)paint(g.o,x,item.y,scale,item.size<=26?gold:cream);
   x+=g.ha*scale;
  }
 }
 return {width,height,data:pixels};
}
