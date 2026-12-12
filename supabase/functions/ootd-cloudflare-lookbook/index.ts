import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {Image} from 'npm:imagescript@3.20.3';
import {brandLookbook,squareReference} from './watermark.ts';
import {minimalEdit} from './quality.ts';
const env=(name:string)=>{try{return Deno.env.get(name)||'';}catch{return '';}};
const named=(name:string)=>{try{return JSON.parse(env(name)).default||'';}catch{return '';}};
const db=createClient(env('SUPABASE_URL'),named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
const token=env('Cloudflare_API Key').trim()||env('Cloudflare_API_Key').trim()||env('CLOUDFLARE_AI_API_TOKEN').trim();
const account='85c6056f581dda2e0bc9369bbf465dbe';
const model='@cf/black-forest-labs/flux-2-klein-4b';
const createImage=(width:number,height:number)=>new Image(width,height);
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const response=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const masters=db.storage.from('ootd-media-masters');
const hash=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes)))).map(b=>b.toString(16).padStart(2,'0')).join('');
async function persist(path:string,bytes:Uint8Array,type:string){
 const upload=await masters.upload(path,bytes,{contentType:type,cacheControl:'3600',upsert:false});
 if(upload.error)throw Error('preview_storage_failed');
 const check=await masters.download(path);
 if(check.error||!check.data)throw Error('preview_readback_failed');
 const back=new Uint8Array(await check.data.arrayBuffer());
 if(back.length!==bytes.length||back.some((v,i)=>v!==bytes[i]))throw Error('preview_content_mismatch');
}
Deno.serve(async(req)=>{
 if(req.method!=='POST')return response(405,{error:'method_not_allowed'});
 const ticket=req.headers.get('x-ootd-free-lookbook-ticket');
 if(!uuid(ticket)||req.headers.has('origin'))return response(403,{error:'invalid_ticket'});
 const claim=await db.rpc('ootd_free_lookbook_claim',{run_ticket:ticket});
 if(claim.error||!claim.data)return response(409,{error:'not_claimed'});
 const j=claim.data;
 let calls=0;
 try{
  if(!['preserve','cloudflare'].includes(j.mode))throw Error('invalid_mode');
  if(j.mode==='cloudflare'&&!token)throw Error('cloudflare_key_missing');
  const key=j.product_id+'/'+j.source_id+'-1080.webp';
  const source=await db.storage.from('fashion-images').download(key);
  if(source.error||!source.data||source.data.size>5*1024*1024)throw Error('source_unavailable');
  const original=new Uint8Array(await source.data.arrayBuffer()),sourceHash=await hash(original);
  const img=await Image.decode(original);
  const scale=Math.min(1,1024/Math.max(img.width,img.height));
  img.resize(Math.max(1,Math.round(img.width*scale)),Math.max(1,Math.round(img.height*scale)));
  const reference=squareReference(img,createImage);
  const input=await reference.encode();
  const prefix='_preview/cloudflare-lookbook/'+j.product_id+'/'+j.id+'/';
  await persist(prefix+'reference.png',input,'image/png');
  const context=await db.from('products').select('updated_at,status,deleted_at').eq('id',j.product_id).maybeSingle();
  if(context.error||context.data?.updated_at!==j.product_version||context.data?.status!=='active'||context.data?.deleted_at)throw Error('product_changed');
  let bytes:Uint8Array;
  if(j.mode==='preserve'){
   // Never infer a garment mask from an opaque photo. Preserve the entire source.
   // Use a neutral matte outside its bounds only, without cropping or repainting.
   const fitted=Math.min(1,976/Math.max(img.width,img.height));
   img.resize(Math.max(1,Math.round(img.width*fitted)),Math.max(1,Math.round(img.height*fitted)));
   const canvas=new Image(1024,1024);
   const x=Math.floor((1024-img.width)/2),y=Math.floor((1024-img.height)/2);
   const rgba=canvas.bitmap,src=img.bitmap;
   for(let i=0;i<rgba.length;i+=4){rgba[i]=245;rgba[i+1]=242;rgba[i+2]=236;rgba[i+3]=255;}
   for(let row=0;row<img.height;row++)for(let col=0;col<img.width;col++){
    const p=(row*img.width+col)*4,q=((row+y)*1024+col+x)*4,alpha=src[p+3]/255;
    for(let c=0;c<3;c++)rgba[q+c]=Math.round(src[p+c]*alpha+rgba[q+c]*(1-alpha));
   }
   bytes=await canvas.encode();
  }else{
  const form=new FormData();
  form.set('prompt','Edit this reference into one premium modest fashion lookbook image. Treat the product in the reference as the sole product truth, including bags and accessories. Preserve its shape, hardware, straps, closures, logos, finish and materials. Preserve the actual color, print scale and placement, fabric texture, stitches, buttons, seams, construction, cut, sleeve shape and length exactly. Keep the garment and pose where possible. Do not redraw the garment, move seams, simplify intricate prints or change the original pose. Make the smallest edit possible, restricted to the background and gentle ambient lighting. Neutral warm ivory studio, subtle shadows, full garment visible, realistic fabric. No extra accessories, redesign, recoloring, added text, logos, collage or borders. Do not invent missing garment details. Square photograph.');
  form.set('width','1024');form.set('height','1024');
  // FLUX Klein accepts reference images no larger than 512x512.
  const modelReference=reference.clone();modelReference.resize(512,512);
  const squareInput=await modelReference.encode();
  form.set('input_image_0',new Blob([new Uint8Array(squareInput)],{type:'image/png'}),'reference.png');
  calls=1;
  const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/ai/run/'+model,{method:'POST',headers:{Authorization:'Bearer '+token},body:form,signal:AbortSignal.timeout(65000)});
  if(!r.ok){
   const problem=await r.json().catch(()=>null);
   const code=problem?.errors?.[0]?.code;
   throw Error('cloudflare_http_'+r.status+(Number.isSafeInteger(code)?'_'+code:''));
  }
  const ct=r.headers.get('content-type')||'';
  if(ct.startsWith('image/'))bytes=new Uint8Array(await r.arrayBuffer());
  else{const result=await r.json(),b=result.result?.image??result.image;if(typeof b!=='string'||b.length>14000000)throw Error('invalid_output');bytes=Uint8Array.from(atob(b.replace(/^data:image\/[^;]+;base64,/,'')),c=>c.charCodeAt(0));}
  }
  if(bytes.length<16||bytes.length>10000000)throw Error('invalid_output');
  const decodedOutput=await Image.decode(bytes);
  if(decodedOutput.width!==1024||decodedOutput.height!==1024)throw Error('unexpected_dimensions');
  const quality=j.mode==='cloudflare'?minimalEdit(reference,decodedOutput):{pass:false,reason:'manual_preserve'};
  const output=await brandLookbook(decodedOutput,(text,style)=>Image.renderText(text,style),(image,label,x,y)=>image.composite(label,{x,y}));
  bytes=new Uint8Array(await output.encode());
  const rawType='image/png';
  const masterPath=prefix+'master.png';
  await persist(masterPath,bytes,rawType);
  output.resize(1080,1080);const full=await output.encodeWebP({quality:90,effort:1,threads:1});
  output.resize(360,360);const thumb=await output.encodeWebP({quality:88,effort:1,threads:1});
  for(const [name,b,size] of [['1080.webp',full,1080],['360.webp',thumb,360]] as const){
   const decoded=await Image.decode(b);if(decoded.width!==size||decoded.height!==size)throw Error('invalid_derivative');
   await persist(prefix+name,b,'image/webp');
  }
  const metrics={pipeline:'review-v2',mode:j.mode,model:j.mode==='preserve'?'original-pixel-frame-v1':model,calls,estimated_neurons:j.mode==='preserve'?0:140,source_sha256:sourceHash,detail_sha256:await hash(full),thumbnail_sha256:await hash(thumb),master_sha256:await hash(bytes),master_path:masterPath,master_type:rawType,master_bytes:bytes.length,detail_bytes:full.length,thumbnail_bytes:thumb.length,detail_path:prefix+'1080.webp',thumbnail_path:prefix+'360.webp',reference_path:prefix+'reference.png',branding_version:'editorial-v2',auto_quality:quality,visual_review_required:!j.automated_brand||!quality.pass};
  const saved=await db.from('ootd_free_lookbook_jobs').update({state:'review',finished_at:new Date().toISOString(),metrics,error_code:null}).eq('id',j.id).eq('state','generating').select('id').maybeSingle();
  if(saved.error||!saved.data)throw Error('job_write_failed');
  if(j.automated_brand&&j.mode==='cloudflare'&&quality.pass){
   // Reuse the existing verified publication path. Ticket is scoped to this recent job.
   try{const published=await fetch(env('SUPABASE_URL')+'/functions/v1/ootd-cover',{method:'POST',headers:{'Content-Type':'application/json','x-ootd-auto-cover-ticket':ticket},body:JSON.stringify({action:'free_auto_publish',job_id:j.id}),signal:AbortSignal.timeout(40000)});const result=await published.json().catch(()=>null);if(published.ok&&result?.state==='published')return response(200,{state:'published',id:j.id,calls});}catch{/* Keep private review available; never rerun AI on ambiguous publish. */}
  }
  return response(200,{state:'review',id:j.id,calls,quality:quality.reason});
 }catch(e){
  const code=e instanceof Error&&/^[a-z0-9_]{1,80}$/.test(e.message)?e.message:'preview_failed';
  await db.from('ootd_free_lookbook_jobs').update({state:'failed',error_code:code,finished_at:new Date().toISOString(),metrics:{calls}}).eq('id',j.id).eq('state','generating');
  return response(200,{state:'failed',error_code:code,calls});
 }
});
