import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {Image} from 'npm:imagescript@3.20.3';
import {imageForm,webp,fidelityPayload,fidelityPass,fidelityDecision,containSize,safeRect,purposes,isPurpose,versionFor,lookbookReferencePayload,alternateReference,selectedReference,productFocus,wideGuideSize,type ReferenceCandidate,type Purpose,type ProductContext} from './model.ts';
const env=(n:string)=>{try{return Deno.env.get(n)||'';}catch{return '';}},named=(n:string)=>{try{return JSON.parse(env(n)).default||'';}catch{return '';}};
const url=env('SUPABASE_URL'),pub=named('SUPABASE_PUBLISHABLE_KEYS')||env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY'),secret=named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY'),openai:string=''; // Paid image generation is disabled in free-only mode.
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const db=createClient(url,secret,opts),bucket=db.storage.from('fashion-images');
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
async function job(id:string){const r=await db.from('ootd_cover_jobs').select('*').eq('id',id).maybeSingle();if(r.error)throw Error('job_read');return r.data;}
async function update(id:string,from:string,values:Record<string,unknown>){const r=await db.from('ootd_cover_jobs').update({...values,updated_at:new Date().toISOString()}).eq('id',id).eq('state',from).select('*').maybeSingle();if(r.error)throw Error('job_write');return r.data;}
const path=(j:any,w:number)=>j.product_id+'/'+j.id+'-'+w+'.webp';
async function download(p:string){const r=await bucket.download(p);if(r.error||!r.data||r.data.size>5*1024*1024)throw Error('media_unavailable');const b=new Uint8Array(await r.data.arrayBuffer());if(!webp(b))throw Error('invalid_webp');return b;}
async function productContext(j:any):Promise<ProductContext>{
 const p=await db.from('products').select('name,category_id,updated_at').eq('id',j.product_id).maybeSingle();
 if(p.error||!p.data||p.data.updated_at!==j.product_version)throw Error('product_context_stale');
 const c=p.data.category_id?await db.from('categories').select('name').eq('id',p.data.category_id).maybeSingle():null;
 if(c?.error||!p.data.name||!c?.data?.name)throw Error('product_context_unavailable');
 return {name:p.data.name,category:c.data.name};
}
async function source(j:any){const r=await db.from('product_images').select('url,alt').eq('id',j.source_id).eq('product_id',j.product_id).maybeSingle();if(r.error||r.data?.url!==j.product_id+'/'+j.source_id+'-1080.webp'||String(r.data.alt??'').startsWith('Visual AI: '))throw Error('source_invalid');return download(r.data.url);}
async function chooseReference(j:any,context:ProductContext){
 const [gallery,history]=await Promise.all([
  db.from('product_images').select('id,url,alt').eq('product_id',j.product_id).order('position').order('id'),
  db.from('ootd_cover_jobs').select('source_id').eq('product_id',j.product_id).eq('product_version',j.product_version).eq('purpose','catalog_cover').eq('state','failed').in('error_code',['fidelity_or_focus_not_confirmed','premium_quality_not_confirmed'])
 ]);
 if(gallery.error||history.error)throw Error('source_review_unavailable');
 const originalIds=new Set<string>(j.original_ids??[]),failed=new Set(history.data.map(row=>row.source_id));
 const originals=gallery.data.filter(row=>originalIds.has(row.id)&&row.url===j.product_id+'/'+row.id+'-1080.webp'&&!String(row.alt??'').startsWith('Visual AI:'));
 const eligible=originals.slice(0,9);
 const candidates=(await Promise.all(eligible.map(async (row):Promise<ReferenceCandidate|null>=>{
  try{const bytes=await download(row.url);if(bytes.length>400*1024)return null;return {id:row.id,bytes,rejected:failed.has(row.id)};}catch{return null;}
 }))).filter((v):v is ReferenceCandidate=>v!==null);
 if(!candidates.length)throw Error('source_review_unavailable');
 const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+openai,'Content-Type':'application/json'},body:JSON.stringify(lookbookReferencePayload(context,candidates)),signal:AbortSignal.timeout(22000)});
 console.info('ootd-cover: reference_review_http='+response.status);
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error('source_review_unavailable');}
 const review=await response.json(),selected=selectedReference(review,candidates.length);
 if(selected===-1){await update(j.id,'generating',{verification_result:{stage:'source_selection',complete:false,reason:'Tidak ada foto sumber yang dinilai cukup memperlihatkan konstruksi produk.'}});throw Error('source_incomplete');}
 if(selected===null)throw Error('source_review_unavailable');
 const chosen=candidates[selected];
 if(!chosen)throw Error('source_review_unavailable');
 // Persist the exact source used; final fidelity and gallery snapshot use the same original.
 const alternate=alternateReference(review,candidates.length,selected);
 const second=originals.length<59&&alternate!==null?candidates[alternate]:null;
 const saved=await update(j.id,'generating',{
  source_id:chosen.id,recovery_policy:2,
  secondary_id:second?crypto.randomUUID():null,secondary_source_id:second?.id??null,
  verification_result:{lookbook:true}
 });
 if(!saved)throw Error('source_selection_stale');
 console.info('ootd-cover: reference_selected '+(selected+1)+'/'+candidates.length);
 return saved;
}
async function store(j:any,w:number,b:Uint8Array){const r=await bucket.upload(path(j,w),b,{contentType:'image/webp',cacheControl:'31536000',upsert:false});if(r.error&&j.purpose!=='catalog_cover'){try{await download(path(j,w));return;}catch{throw Error('storage_failed');}}if(j.purpose==='catalog_cover'){const saved=await download(path(j,w));if(saved.length!==b.length||saved.some((v,i)=>v!==b[i]))throw Error('storage_content_mismatch');}}
function errorCode(e:unknown){if(e instanceof Error&&['AbortError','TimeoutError'].includes(e.name))return 'provider_timeout';return e instanceof Error&&/^[a-z0-9_]{1,100}$/i.test(e.message)?e.message:'request_uncertain';}
async function permitted(j:any){
 if(!j?.automatic)return true;
 const r=await db.from('ootd_cover_settings').select('enabled,enabled_since').eq('id',true).single();
 if(r.error)throw Error('settings_read');
 return r.data.enabled===true&&!!r.data.enabled_since&&Date.parse(j.created_at)>=Date.parse(r.data.enabled_since);
}
async function coverSnapshot(){
 const [cfg,h,images]=await Promise.all([
 db.from('ootd_cover_settings').select('enabled,style,updated_at,recovery_enabled').eq('id',true).single(),
 db.from('ootd_cover_jobs').select('id,product_id,source_id,recovery_policy,state,model,purpose,pipeline_version,output_width,output_height,fidelity,error_code,usage,verification_usage,verification_result,automatic,created_at,updated_at,products(name)').order('created_at',{ascending:false}).limit(50),
 db.from('product_images').select('id,product_id').like('alt','Visual AI:%').limit(1000)
 ]);
 if(cfg.error||h.error||images.error)throw Error('cover_snapshot');
 const current=new Set(images.data.map(i=>i.id));
 return {settings:cfg.data,jobs:h.data.map(j=>({...j,current:current.has(j.id)})),covered:images.data.map(i=>i.product_id)};
}
// The size budgets are soft: prefer the high-quality candidate over destructive compression.
async function adaptiveLookbook(img:Image,width:360|1080){
 const target=(width===360?80:250)*1024;
 const quality=width===360?92:94,lower=width===360?88:90;
 const encode=async(q:number)=>{const b=await img.encodeWebP({quality:q,effort:1,threads:1});if(!webp(b))throw Error('lookbook_webp_invalid');return b;};
 let bytes=await encode(quality),used=quality,reason:string|null=null;
 if(bytes.length>target){
  const candidate=await encode(lower);
  // Compare decoded pixels, including edge/color differences; conservative local error gate.
  const decoded=await Image.decode(candidate),base=img.bitmap,test=decoded.bitmap;
  let total=0,peak=0,count=0,edgeBase=0,edgeTest=0,edgeError=0;
  const luma=(a:Uint8Array|Uint8ClampedArray,i:number)=>(77*a[i]+150*a[i+1]+29*a[i+2])/256;
  if(decoded.width===img.width&&decoded.height===img.height&&base.length===test.length){
   for(let i=0;i<base.length;i+=4){
    for(let c=0;c<3;c++){const d=Math.abs(base[i+c]-test[i+c]);total+=d;peak=Math.max(peak,d);count++;}
   }
   // Measure local luminance gradients in both directions, including fine text/fabric edges.
   for(let y=0;y<img.height-1;y+=2)for(let x=0;x<img.width-1;x+=2){const i=(y*img.width+x)*4;for(const k of [i+4,i+img.width*4]){const a=luma(base,k)-luma(base,i),b=luma(test,k)-luma(test,i);if(Math.abs(a)<12)continue;edgeBase+=Math.abs(a);edgeTest+=Math.abs(b);edgeError+=Math.abs(a-b);}}
   const edgesPreserved=edgeBase===0||(edgeTest/edgeBase>=.93&&edgeTest/edgeBase<=1.07&&edgeError/edgeBase<=.14);
   if(count>0&&total/count<=2.5&&peak<=32&&edgesPreserved&&candidate.length<bytes.length){bytes=candidate;used=lower;}
  }
  if(bytes.length>target)reason='quality_preserved_over_target';
 }
 const check=await Image.decode(bytes);
 if(check.width!==img.width||check.height!==img.height)throw Error('lookbook_dimensions');
 const metrics={width:img.width,height:img.height,bytes:bytes.length,quality:used,target_bytes:target,exception:reason};
 console.info('ootd-cover: lookbook_compression '+JSON.stringify(metrics));
 return {bytes,metrics};
}
async function saveMaster(j:any,id:string,bytes:Uint8Array){
 const master=db.storage.from('ootd-media-masters'),key=j.product_id+'/'+id+'-photo-master';
 const stored=await master.upload(key,bytes,{contentType:'image/webp',cacheControl:'3600',upsert:false});
 const existing=await master.download(key);
 if(existing.error||!existing.data)throw Error(stored.error?'master_storage_failed':'master_readback_failed');
 const old=new Uint8Array(await existing.data.arrayBuffer());
 if(old.length!==bytes.length||old.some((value,i)=>value!==bytes[i]))throw Error('master_storage_conflict');
}
async function normalize(bytes:Uint8Array,purpose:Purpose){
 const decoded=await Image.decode(bytes),fit=containSize(decoded.width,decoded.height,purpose);
 decoded.resize(fit.innerWidth,fit.innerHeight);
 const canvas=new Image(fit.width,fit.height).fill(0xf3eee8ff);
 canvas.composite(decoded,fit.x,fit.y);
 const result=purpose==='catalog_cover'?await adaptiveLookbook(canvas,1080):{bytes:await canvas.encodeWebP({quality:78,effort:0,threads:1}),metrics:null};
 if(!webp(result.bytes)||result.bytes.length>(purpose==='catalog_cover'?2:1)*1024*1024)throw Error('normalized_media_invalid');
 return result;
}
async function dressGuide(original:Uint8Array){
 const decoded=await Image.decode(original),fit=wideGuideSize(decoded.width,decoded.height);
 decoded.resize(fit.width,fit.height);
 const canvas=new Image(1024,1024).fill(0xece7e1ff);
 canvas.composite(decoded,fit.x,fit.y);
 const bytes=await canvas.encodeWebP({quality:90,effort:0,threads:1});
 if(!webp(bytes)||bytes.length>1024*1024)throw Error('source_guide_invalid');
 return bytes;
}
async function generate(id:string){
 let j=await update(id,'queued',{state:'generating'});if(!j)return job(id);
 try{
 if(!await permitted(j))throw Error('automation_disabled');if(!openai)throw Error('openai_key_missing');const context=await productContext(j);
 if(j.purpose==='catalog_cover'){
  if(j.pipeline_version!==versionFor('catalog_cover'))throw Error('catalog_pipeline_retired');
  j=await chooseReference(j,context);
 }
 if(!await permitted(j))throw Error('automation_disabled');await productContext(j);
 const purpose:Purpose=isPurpose(j.purpose)?j.purpose:'catalog_cover';
 const render=async(outputId:string,sourceId:string,edition?:0|1)=>{
  const original=await source({...j,source_id:sourceId});
  const wide=j.purpose==='catalog_cover'&&productFocus(context)==='dress';
  const reference=wide?await dressGuide(original):original;
  const r=await fetch('https://api.openai.com/v1/images/edits',{method:'POST',headers:{Authorization:'Bearer '+openai},body:imageForm(new Blob([new Uint8Array(reference)],{type:'image/webp'}),context,purpose,wide,edition),signal:AbortSignal.timeout(80000)});
  console.info('ootd-cover: image_api_status='+r.status);
  if(!r.ok){const e=await r.json().catch(()=>null);throw Error('image_http_'+r.status+'_'+String(e?.error?.code??'unknown').replace(/[^a-zA-Z0-9_]/g,'').slice(0,60));}
  const v=await r.json(),b=v?.data?.[0]?.b64_json;if(typeof b!=='string'||b.length>2*1024*1024)throw Error('image_output_invalid');
  const bytes=Uint8Array.from(atob(b),c=>c.charCodeAt(0));if(!webp(bytes)||bytes.length>1024*1024)throw Error('image_output_invalid');
  const normalized=await normalize(bytes,purpose);
  if(purpose==='catalog_cover')await saveMaster(j,outputId,bytes);
  await store({...j,id:outputId},1080,normalized.bytes);
  return {id:outputId,master_bytes:bytes.length,detail:normalized.metrics,usage:v.usage??null};
 };
 const renders=[render(j.id,j.source_id,purpose==='catalog_cover'?0:undefined)];
 if(j.secondary_id)renders.push(render(j.secondary_id,j.secondary_source_id,1));
 const outputs=await Promise.allSettled(renders);
 const failure=outputs.find(output=>output.status==='rejected');
 if(failure?.status==='rejected')throw failure.reason;
 const primary=outputs[0];
 if(primary.status!=='fulfilled')throw Error('image_output_invalid');
 const {usage}=primary.value;
 const compression=outputs.flatMap(o=>o.status==='fulfilled'?[{id:o.value.id,master_bytes:o.value.master_bytes,detail:o.value.detail}]:[]);
 const saved=await update(id,'generating',{state:'generated',pipeline_version:versionFor(purpose),usage,output_width:purposes[purpose].width,output_height:purposes[purpose].height,error_code:null,...(purpose==='catalog_cover'?{verification_result:{...j.verification_result,compression}}:{})});
 if(!saved)return job(id);
 if(purpose==='catalog_cover'){
  return process(id);
 }
 return saved;
 }catch(e){const code=errorCode(e);console.warn('ootd-cover: '+code);return update(id,'generating',{state:'failed',error_code:code});}
}
async function thumbnail(j:any,img:Image){
 if(j.purpose==='catalog_cover'){
  img.resize({width:Math.min(360,img.width)});
  const result=await adaptiveLookbook(img,360);if(result.bytes.length>512*1024)throw Error('thumbnail_transport_limit');await store(j,360,result.bytes);return result.metrics;
 }
 img.resize({width:Math.min(360,img.width)});let thumb=await img.encodeWebP({quality:75,effort:0,threads:1});if(thumb.length>80*1024)thumb=await img.encodeWebP({quality:60,effort:0,threads:1});if(thumb.length>100*1024||!webp(thumb))throw Error('thumbnail_invalid');
 await store(j,360,thumb);
}
async function process(id:string){
 const j=await update(id,'generated',{state:'processing'});if(!j)return job(id);
 try{
 if(!await permitted(j))throw Error('automation_disabled');const context=await productContext(j),b=await download(path(j,1080));
 const purpose:Purpose=isPurpose(j.purpose)?j.purpose:'catalog_cover';const img=await Image.decode(b),expected=purposes[purpose];if(j.pipeline_version!==versionFor(purpose)||img.width!==expected.width||img.height!==expected.height)throw Error('image_dimensions');
 // Catalog output is accepted after deterministic media validation; never call a paid visual judge.
 if(purpose==='catalog_cover'){
  const thumbMetrics=[{id:j.id,thumbnail:await thumbnail(j,img)}];
  if(j.secondary_id){
   const second={...j,id:j.secondary_id};
   const alternate=await Image.decode(await download(path(second,1080)));
   if(alternate.width!==expected.width||alternate.height!==expected.height)throw Error('image_dimensions');
   thumbMetrics.push({id:j.secondary_id,thumbnail:await thumbnail(second,alternate)});
  }
  const ready=await update(id,'processing',{state:'ready',fidelity:'pass',error_code:null,verification_result:{lookbook:j.verification_result?.lookbook===true,stage:'technical_validation',reason:'Foto valid dan siap diterapkan tanpa penilaian AI tambahan.',compression:thumbMetrics.map(t=>({...((j.verification_result?.compression??[]).find((c:any)=>c.id===t.id)??{}),...t})),previous_review:j.verification_result??null}});
  if(!ready)return job(id);
  const result=await apply(id);
  if(result!=='published'&&result!=='not_ready'&&result!=='missing_media')await update(id,'ready',{state:'failed',error_code:result});
  return job(id);
 }
 const a=await source(j),area=safeRect(purpose),usable=await img.clone().crop(area.x,area.y,area.width,area.height).encodeWebP({quality:85,effort:0,threads:1});
 const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+openai,'Content-Type':'application/json'},body:JSON.stringify(fidelityPayload(a,b,context,purpose,usable)),signal:AbortSignal.timeout(60000)});
 console.info('ootd-cover: fidelity_api_status='+r.status);
 const reviewed=await r.json().catch(()=>null),decision=fidelityDecision(reviewed);if(!r.ok||!fidelityPass(reviewed))return update(id,'processing',{state:'failed',fidelity:'review',error_code:r.ok?(decision?.pass&&decision.focus_pass&&!decision.aesthetic_pass?'premium_quality_not_confirmed':'fidelity_or_focus_not_confirmed'):'verification_http_'+r.status,verification_usage:reviewed?.usage??null,verification_result:fidelityDecision(reviewed)??{error:r.ok?'invalid_review':'verification_http_'+r.status}});
 
 await thumbnail(j,img);return update(id,'processing',{state:'ready',fidelity:'pass',verification_usage:reviewed?.usage??null,verification_result:fidelityDecision(reviewed)});
 }catch(e){const code=errorCode(e);console.warn('ootd-cover: '+code);return update(id,'processing',{state:'failed',error_code:code});}
}
async function apply(id:string){const r=await db.rpc('ootd_cover_apply',{job:id});if(r.error)throw Error('apply_failed');return r.data;}
async function view(j:any){if(!j)return null;const r=['generated','processing','ready','published','failed'].includes(j.state)?await bucket.createSignedUrl(path(j,1080),300):null;return {id:j.id,state:j.state,model:j.model,fidelity:j.fidelity,error_code:j.error_code,verification_result:j.verification_result,preview:r?.data?.signedUrl??null};}

const previewBucket=db.storage.from('ootd-media-masters');
const sha256=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes)))).map(b=>b.toString(16).padStart(2,'0')).join('');
async function freeJob(id:string){const r=await db.from('ootd_free_lookbook_jobs').select('id,product_id,source_id,product_version,state,metrics,error_code,reviewed_by,created_at').eq('id',id).maybeSingle();if(r.error)throw Error('free_job_read');return r.data;}
async function freeSnapshot(){
 const r=await db.from('ootd_free_lookbook_jobs').select('id,product_id,source_id,state,error_code,created_at,metrics,mode').order('created_at',{ascending:false}).limit(50);
 if(r.error)throw Error('free_status');
 return {jobs:(r.data??[]).map(j=>({id:j.id,product_id:j.product_id,source_id:j.source_id,state:j.state,error_code:j.error_code,created_at:j.created_at,mode:j.mode,reviewable:j.metrics?.pipeline==='review-v2',hash:j.metrics?.detail_sha256??null}))};
}
async function freeSources(product:string){
 const r=await db.from('product_images').select('id,url,alt,position').eq('product_id',product).order('position');
 if(r.error)throw Error('free_sources');
 const eligible=(r.data??[]).filter(i=>i.url===product+'/'+i.id+'-1080.webp'&&!i.alt.startsWith('Visual AI:')&&!i.alt.startsWith('Lookbook:'));
 const signed=await bucket.createSignedUrls(eligible.map(i=>i.url),300);
 if(signed.error)throw Error('source_preview');
 return {sources:eligible.map(i=>({id:i.id,position:i.position,url:signed.data?.find(s=>s.path===i.url)?.signedUrl??null}))};
}
async function verifiedPreview(path:string,hash:string){
 const r=await previewBucket.download(path);if(r.error||!r.data)throw Error('preview_missing');
 const bytes=new Uint8Array(await r.data.arrayBuffer());if(await sha256(bytes)!==hash)throw Error('preview_changed');return bytes;
}
async function storeApproved(target:ReturnType<typeof db.storage.from>,path:string,bytes:Uint8Array,type:string){
 const result=await target.upload(path,bytes,{contentType:type,cacheControl:'31536000',upsert:false});
 // Idempotent retry is allowed only when the object is byte-identical.
 const check=await target.download(path);if(check.error||!check.data||await sha256(new Uint8Array(await check.data.arrayBuffer()))!==await sha256(bytes))throw Error(result.error?'publish_upload':'publish_readback');
}
async function publishFree(j:NonNullable<Awaited<ReturnType<typeof freeJob>>>,reviewer:string,expectedHash:string){
 const m=j.metrics,prefix=j.product_id+'/'+j.id;
 if(m?.mode==='preserve'&&(m.calls!==0||m.estimated_neurons!==0))return 'invalid_pipeline';
 if(m?.pipeline!=='review-v2'||m.detail_sha256!==expectedHash||!['review','approved'].includes(j.state))return 'not_approved';
 const original=await download(j.product_id+'/'+j.source_id+'-1080.webp');
 if(await sha256(original)!==m.source_sha256)return 'stale';
 const [full,thumb,master]=await Promise.all([verifiedPreview(m.detail_path,m.detail_sha256),verifiedPreview(m.thumbnail_path,m.thumbnail_sha256),verifiedPreview(m.master_path,m.master_sha256)]);
 const [f,t]=await Promise.all([Image.decode(full),Image.decode(thumb)]);
 if(f.width!==1080||f.height!==1080||t.width!==360||t.height!==360||!webp(full)||!webp(thumb))return 'invalid_dimensions';
 const approved=await db.from('ootd_free_lookbook_jobs').update({state:'approved',reviewed_by:reviewer,reviewed_at:new Date().toISOString()}).eq('id',j.id).eq('state',j.state).select('id').maybeSingle();
 if(approved.error||!approved.data)return 'not_approved';
 await storeApproved(previewBucket,prefix+'-photo-master',master,m.master_type);
 await storeApproved(bucket,prefix+'-1080.webp',full,'image/webp');await storeApproved(bucket,prefix+'-360.webp',thumb,'image/webp');
 const applied=await db.rpc('ootd_free_lookbook_publish',{target_job:j.id,reviewer,expected_hash:expectedHash});
 if(applied.error)throw Error('publish_failed');return applied.data;
}

Deno.serve(async(req)=>{
 const origin=req.headers.get('origin')??'',allowed=['https://studio.ootd.web.id','http://127.0.0.1:4173'].includes(origin),headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
 if(allowed){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Headers']='authorization,apikey,content-type,x-client-info';headers['Access-Control-Allow-Methods']='POST,OPTIONS';}
 const respond=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&!allowed)return respond(403,{error:'Origin tidak diizinkan.'});if(req.method==='OPTIONS')return new Response(null,{status:204,headers});if(req.method!=='POST')return respond(405,{error:'Metode tidak diizinkan.'});
 try{
 const raw=await req.text();if(raw.length>2000)return respond(413,{error:'Request terlalu besar.'});let b:any;try{b=JSON.parse(raw);}catch{return respond(400,{error:'Request tidak valid.'});}
 const internal=req.headers.get('x-ootd-cover-job');
 if(internal!==null){
  if(origin||req.headers.get('apikey')!==pub||!uuid(internal)||!['generate','process','apply','preview'].includes(b.action))return respond(403,{error:'Job tidak sah.'});
  const queued=await job(internal);
  if(!queued||req.headers.get('x-ootd-cover-ticket')!==queued.internal_ticket)return respond(403,{error:'Job tidak sah.'});
  if(b.action==='preview')return respond(200,{job:await view(queued)});
  if(b.action==='apply'){const result=await apply(internal);if(result==='missing_media')await update(internal,'ready',{state:'generated',error_code:result});else if(result!=='published'&&result!=='not_ready')await update(internal,'ready',{state:'failed',error_code:result});return respond(200,{result});}
  return respond(409,{error:'Generator berbayar dinonaktifkan. Gunakan foto asli atau unggah Lookbook yang sudah dibuat.'});
 }
 const token=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];if(!token)return respond(401,{error:'Masuk ke Studio.'});
 const client=createClient(url,pub,{...opts,global:{headers:{Authorization:'Bearer '+token}}}),{data,error}=await client.auth.getUser(token);if(error||data.user?.app_metadata?.role!=='admin')return respond(403,{error:'Akses admin diperlukan.'});
 const access=await client.rpc('ootd_studio_access');if(access.error||access.data!==true)return respond(403,{error:'Akses Studio tidak aktif.'});
 const claims=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(claims.aal!=='aal2'){const pref=await client.rpc('ootd_totp_required');if(pref.error||pref.data!==false)return respond(403,{error:'Verifikasi diperlukan.'});}
 const ownerAccess=await client.rpc('ootd_team_owner');if(ownerAccess.error||ownerAccess.data!==true)return respond(403,{error:'Akses Owner diperlukan.'});
 if(['free_status','free_sources','free_generate','free_preview','free_approve','free_reject'].includes(b.action)){
  if(b.action==='free_status')return respond(200,await freeSnapshot());
  if(!uuid(b.product_id))return respond(400,{error:'Produk tidak valid.'});
  const perm=await client.rpc('ootd_can_edit_product',{target:b.product_id});if(perm.error||perm.data!==true)return respond(403,{error:'Akses edit produk diperlukan.'});
  if(b.action==='free_sources')return respond(200,await freeSources(b.product_id));
  if(b.action==='free_generate'){
   if(!uuid(b.source_id))return respond(400,{error:'Pilih foto referensi asli.'});
   const mode=b.mode??'preserve';if(!['preserve','cloudflare'].includes(mode))return respond(400,{error:'Mode gambar tidak valid.'});
   const reservation=await db.rpc('ootd_free_lookbook_reserve',{target:b.product_id,original:b.source_id,render_mode:mode});
   if(reservation.error||!reservation.data)return respond(409,{error:'Kuota harian habis, foto sudah diproses, galeri lengkap, atau job sedang berjalan.'});
   // One request per reservation; no retry and no paid fallback.
   const result=await fetch(url+'/functions/v1/ootd-cloudflare-lookbook',{method:'POST',headers:{'Content-Type':'application/json','x-ootd-free-lookbook-ticket':reservation.data},body:'{}',signal:AbortSignal.timeout(110000)});
   if(!result.ok)return respond(503,{error:'Status generator belum pasti. Segarkan daftar; jangan ulangi otomatis.'});
   return respond(200,await freeSnapshot());
  }
  if(!uuid(b.job_id))return respond(400,{error:'Job tidak valid.'});
  const j=await freeJob(b.job_id);if(!j||j.product_id!==b.product_id)return respond(404,{error:'Job tidak ditemukan.'});
  if(b.action==='free_preview'){
   if(!['review','approved','rejected','published'].includes(j.state)||!j.metrics?.detail_path)return respond(409,{error:'Pratinjau belum tersedia.'});
   const [source,detail]=await Promise.all([bucket.createSignedUrl(j.product_id+'/'+j.source_id+'-1080.webp',300),previewBucket.createSignedUrl(j.metrics.detail_path,300)]);
   if(source.error||detail.error)return respond(503,{error:'Pratinjau belum tersedia.'});
   return respond(200,{source:source.data.signedUrl,result:detail.data.signedUrl,hash:j.metrics.detail_sha256??null});
  }
  if(b.action==='free_reject'){
   const r=await db.from('ootd_free_lookbook_jobs').update({state:'rejected',reviewed_by:data.user.id,reviewed_at:new Date().toISOString(),error_code:'owner_rejected'}).eq('id',j.id).eq('state','review').select('id').maybeSingle();
   if(r.error||!r.data)return respond(409,{error:'Status hasil berubah. Segarkan.'});
   return respond(200,await freeSnapshot());
  }
  if(b.checked!==true||typeof b.hash!=='string'||!/^([a-f0-9]{64})$/.test(b.hash))return respond(400,{error:'Periksa dan konfirmasi kesesuaian visual terlebih dahulu.'});
  const result=await publishFree(j,data.user.id,b.hash);
  if(result!=='published')return respond(409,{error:'Foto belum dapat diterbitkan: '+result+'. Foto asli tetap tersedia.'});
  return respond(200,await freeSnapshot());
 }
 if(['cover_status','cover_configure','cover_enqueue','cover_restore','cover_preview'].includes(b.action)){
  const owner=await client.rpc('ootd_team_owner');if(owner.error||owner.data!==true)return respond(403,{error:'Akses Owner diperlukan.'});
  if(b.action==='cover_status')return respond(200,await coverSnapshot());
  if(b.action==='cover_preview'){if(!uuid(b.job_id))return respond(400,{error:'Job tidak valid.'});const j=await job(b.job_id);if(!j)return respond(404,{error:'Job tidak ditemukan.'});const permission=await client.rpc('ootd_can_edit_product',{target:j.product_id});if(permission.error||permission.data!==true)return respond(403,{error:'Akses edit produk diperlukan.'});return respond(200,{job:await view(j)});}
  if(b.action==='cover_configure'){
   if(b.enabled===true)return respond(409,{error:'Generator berbayar dinonaktifkan dalam mode gratis.'});
   if(typeof b.enabled!=='boolean'||typeof b.version!=='string'||!Number.isFinite(Date.parse(b.version)))return respond(400,{error:'Pengaturan tidak valid.'});
   const r=await db.rpc('ootd_cover_configure',{active:b.enabled,expected:b.version});if(r.error)throw Error('settings_write');
   if(r.data!==true)return respond(409,{error:'Pengaturan berubah. Muat ulang.'});
   return respond(200,await coverSnapshot());
  }
  if(!uuid(b.product_id))return respond(400,{error:'Produk tidak valid.'});
  const perm=await client.rpc('ootd_can_edit_product',{target:b.product_id});if(perm.error||perm.data!==true)return respond(403,{error:'Akses edit produk diperlukan.'});
  if(b.action==='cover_enqueue'){
   if(!openai)return respond(409,{error:'Generator berbayar dinonaktifkan. Unggah foto Lookbook secara manual.'});
   if(b.purpose!==undefined&&!isPurpose(b.purpose))return respond(400,{error:'Tujuan gambar tidak valid.'});
   const r=await db.rpc('ootd_cover_enqueue_variant',{target:b.product_id,job:crypto.randomUUID(),variant:b.purpose??'catalog_cover'});
   if(r.error)return respond(409,{error:'Produk tidak aktif, galeri penuh, foto sumber tidak tersedia, atau job masih berjalan.'});
  }else{
   const r=await db.rpc('ootd_cover_restore',{target:b.product_id});if(r.error)throw Error('restore_failed');
   if(!['restored','unchanged'].includes(r.data))return respond(409,{error:'Foto asli belum dapat dipulihkan atau proses masih berjalan.'});
  }
  return respond(200,await coverSnapshot());
 }
 if(!uuid(b.product_id)||!uuid(b.job_id))return respond(400,{error:'Produk atau job tidak valid.'});const perm=await client.rpc('ootd_can_edit_product',{target:b.product_id});if(perm.error||perm.data!==true)return respond(403,{error:'Akses edit produk diperlukan.'});
 if(['generate','process'].includes(b.action)&&!openai)return respond(409,{error:'Generator berbayar dinonaktifkan.'});
 let j=await job(b.job_id);if(j&&j.product_id!==b.product_id)return respond(403,{error:'Job tidak sesuai produk.'});
 if(b.action==='generate'){if(!j){const queued=await db.rpc('ootd_cover_enqueue',{target:b.product_id,job:b.job_id});if(queued.error)return respond(409,{error:'Galeri penuh, cover AI sudah ada, produk tidak aktif, atau job berjalan.'});}j=await generate(b.job_id);}
 else if(b.action==='process')j=await process(b.job_id);
 else if(b.action==='apply'){const result=await apply(b.job_id);if(result!=='published')return respond(409,{error:'Cover belum siap atau galeri berubah.'});j=await job(b.job_id);}
 else if(b.action!=='status')return respond(400,{error:'Aksi tidak valid.'});
 return respond(200,{job:await view(j)});
 }catch{console.warn('ootd-cover: request_failed');return respond(503,{error:'Layanan cover belum tersedia.'});}
});
