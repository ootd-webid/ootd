import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {Image} from 'npm:imagescript@3.20.3';
import {webp} from './model.ts';
const env=(n:string)=>{try{return Deno.env.get(n)||'';}catch{return '';}},named=(n:string)=>{try{return JSON.parse(env(n)).default||'';}catch{return '';}};
const url=env('SUPABASE_URL'),pub=named('SUPABASE_PUBLISHABLE_KEYS')||env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY'),secret=named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY'); // Legacy paid image generation is retired.
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const db=createClient(url,secret,opts),bucket=db.storage.from('fashion-images');
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
async function job(id:string){const r=await db.from('ootd_cover_jobs').select('*').eq('id',id).maybeSingle();if(r.error)throw Error('job_read');return r.data;}
const path=(j:any,w:number)=>j.product_id+'/'+j.id+'-'+w+'.webp';
async function download(p:string){const r=await bucket.download(p);if(r.error||!r.data||r.data.size>5*1024*1024)throw Error('media_unavailable');const b=new Uint8Array(await r.data.arrayBuffer());if(!webp(b))throw Error('invalid_webp');return b;}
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
async function view(j:any){if(!j)return null;const r=['generated','processing','ready','published','failed'].includes(j.state)?await bucket.createSignedUrl(path(j,1080),300):null;return {id:j.id,state:j.state,model:j.model,fidelity:j.fidelity,error_code:j.error_code,verification_result:j.verification_result,preview:r?.data?.signedUrl??null};}

const previewBucket=db.storage.from('ootd-media-masters');
const sha256=async(bytes:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(bytes)))).map(b=>b.toString(16).padStart(2,'0')).join('');
async function freeJob(id:string){const r=await db.from('ootd_free_lookbook_jobs').select('id,product_id,source_id,product_version,state,metrics,error_code,reviewed_by,created_at').eq('id',id).maybeSingle();if(r.error)throw Error('free_job_read');return r.data;}
async function freeSnapshot(){
 const r=await db.from('ootd_free_lookbook_jobs').select('id,product_id,source_id,product_version,state,error_code,created_at,metrics,mode').order('created_at',{ascending:false}).limit(50);
 if(r.error)throw Error('free_status');
 const ids=[...new Set((r.data??[]).filter(j=>['review','approved'].includes(j.state)).map(j=>j.product_id))];
 const products=ids.length?await db.from('products').select('id,updated_at,status,deleted_at').in('id',ids):{data:[],error:null};
 if(products.error)throw Error('free_status');
 const byId=new Map((products.data??[]).map(p=>[p.id,p]));
 return {jobs:(r.data??[]).map(j=>{
  const product=byId.get(j.product_id);
  const stale=['review','approved'].includes(j.state)&&(!product||product.status!=='active'||!!product.deleted_at||product.updated_at!==j.product_version);
  const q=j.metrics?.auto_quality;
  return {id:j.id,product_id:j.product_id,source_id:j.source_id,state:j.state,error_code:j.error_code,created_at:j.created_at,mode:j.mode,stale,quality:q?{pass:q.pass===true,reason:q.reason,mean:q.mean,center:q.center,maxTile:q.maxTile,largeFraction:q.largeFraction,edgeRatio:q.edgeRatio}:null,reviewable:!stale&&j.metrics?.pipeline==='review-v2',hash:j.metrics?.detail_sha256??null};
 })};
}
async function freeSources(product:string){
 const r=await db.from('product_images').select('id,url,alt,position').eq('product_id',product).order('position');
 if(r.error)throw Error('free_sources');
 const eligible=(r.data??[]).filter(i=>i.position===0&&i.url===product+'/'+i.id+'-1080.webp'&&!String(i.alt??'').startsWith('Visual AI:')&&!String(i.alt??'').startsWith('Lookbook:'));
 if(!eligible.length)return {sources:[]};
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
// A product edit may change the timestamp while the actual source stays identical.
async function reviewVersion(j:NonNullable<Awaited<ReturnType<typeof freeJob>>>){
 if(j.state!=='review'||j.metrics?.mode!=='cloudflare'||j.metrics?.pipeline!=='review-v2')return null;
 const path=j.product_id+'/'+j.source_id+'-1080.webp';
 const [product,photo]=await Promise.all([
  db.from('products').select('updated_at').eq('id',j.product_id).eq('status','active').is('deleted_at',null).maybeSingle(),
  db.from('product_images').select('id,alt').eq('product_id',j.product_id).eq('id',j.source_id).eq('position',0).eq('url',path).maybeSingle()
 ]);
 if(product.error||photo.error||!product.data||!photo.data||/^(Visual AI:|Lookbook:)/.test(photo.data.alt??''))return null;
 if(await sha256(await download(path))!==j.metrics.source_sha256)return null;
 return product.data.updated_at as string;
}
async function publishFree(j:NonNullable<Awaited<ReturnType<typeof freeJob>>>,reviewer:string|null,expectedHash:string,reviewedVersion?:string){
 const m=j.metrics,prefix=j.product_id+'/'+j.id;
 if(m?.mode==='preserve'&&(m.calls!==0||m.estimated_neurons!==0))return 'invalid_pipeline';
 if(m?.pipeline!=='review-v2'||m.detail_sha256!==expectedHash||!['review','approved'].includes(j.state))return 'not_approved';
 const version=await db.rpc('ootd_free_lookbook_source_version',{target_job:j.id});
 if(version.error||!version.data?.id||!version.data?.updated_at)return 'stale';
 const original=await download(j.product_id+'/'+j.source_id+'-1080.webp');
 if(await sha256(original)!==m.source_sha256)return 'stale';
 const [full,thumb,master]=await Promise.all([verifiedPreview(m.detail_path,m.detail_sha256),verifiedPreview(m.thumbnail_path,m.thumbnail_sha256),verifiedPreview(m.master_path,m.master_sha256)]);
 const [f,t]=await Promise.all([Image.decode(full),Image.decode(thumb)]);
 if(f.width!==1080||f.height!==1080||t.width!==360||t.height!==360||!webp(full)||!webp(thumb))return 'invalid_dimensions';
 if(reviewer&&reviewedVersion){
  if(await reviewVersion(j)!==reviewedVersion)return 'stale';
  if(reviewedVersion!==j.product_version){
   const refreshed=await db.from('ootd_free_lookbook_jobs').update({product_version:reviewedVersion})
    .eq('id',j.id).eq('state','review').eq('product_version',j.product_version).eq('source_id',j.source_id)
    .eq('metrics->>detail_sha256',expectedHash).select('id').maybeSingle();
   if(refreshed.error||!refreshed.data)return 'stale';
  }
 }
 const approved=await db.rpc('ootd_free_lookbook_preflight',{target_job:j.id,reviewer,expected_hash:expectedHash,source_object:version.data.id,source_version:version.data.updated_at});
 if(approved.error)throw Error('approval_preflight_failed');
 if(approved.data!=='approved')return String(approved.data??'not_approved');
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
 const autoTicket=req.headers.get('x-ootd-auto-cover-ticket');
 if(autoTicket!==null){
  if(origin||!uuid(autoTicket)||b.action!=='free_auto_publish'||!uuid(b.job_id))return respond(403,{error:'invalid_ticket'});
  const result=await db.from('ootd_free_lookbook_jobs').select('id,automated_brand,mode,state,created_at,metrics,auto_dispatched_at').eq('id',b.job_id).eq('ticket',autoTicket).maybeSingle();
  const row=result.data;
  if(result.error||!row||!row.auto_dispatched_at||!(Date.parse(row.auto_dispatched_at)>Date.now()-900000)||row.metrics?.mode!==row.mode||row.metrics?.pipeline!=='review-v2')return respond(403,{error:'invalid_ticket'});
  if(row.mode==='cloudflare'&&(row.metrics?.branding_version!=='editorial-v2'||!['minimal_edit','visual_review_required'].includes(row.metrics?.auto_quality?.reason)))return respond(409,{error:'invalid_output'});
  if(row.state==='published')return respond(200,{state:'published'});
  const j=await freeJob(row.id);
  if(!j)return respond(409,{error:'not_found'});
  const state=await publishFree(j,null,row.metrics.detail_sha256);
  return respond(state==='published'?200:409,{state});
 }
 const internal=req.headers.get('x-ootd-cover-job');
 if(internal!==null){
  if(origin||req.headers.get('apikey')!==pub||!uuid(internal)||!['generate','process','apply','preview'].includes(b.action))return respond(403,{error:'Job tidak sah.'});
  const queued=await job(internal);
  if(!queued||req.headers.get('x-ootd-cover-ticket')!==queued.internal_ticket)return respond(403,{error:'Job tidak sah.'});
  if(b.action==='preview')return respond(200,{job:await view(queued)});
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
   const mode=b.mode??'cloudflare';if(!['preserve','cloudflare'].includes(mode))return respond(400,{error:'Mode gambar tidak valid.'});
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
   const [source,detail]=await Promise.all([bucket.createSignedUrl(j.product_id+'/'+j.source_id+'-1080.webp',300),(j.state==='published'?bucket.createSignedUrl(path(j,1080),300):previewBucket.createSignedUrl(j.metrics.detail_path,300))]);
   if(source.error||detail.error)return respond(503,{error:'Pratinjau belum tersedia.'});
   const reviewedVersion=await reviewVersion(j);
   return respond(200,{source:source.data.signedUrl,result:detail.data.signedUrl,hash:j.metrics.detail_sha256??null,reviewedVersion});
  }
  if(b.action==='free_reject'){
   const r=await db.from('ootd_free_lookbook_jobs').update({state:'rejected',reviewed_by:data.user.id,reviewed_at:new Date().toISOString(),error_code:'owner_rejected'}).eq('id',j.id).eq('state','review').select('id').maybeSingle();
   if(r.error||!r.data)return respond(409,{error:'Status hasil berubah. Segarkan.'});
   return respond(200,await freeSnapshot());
  }
  if(b.checked!==true||typeof b.hash!=='string'||!/^([a-f0-9]{64})$/.test(b.hash))return respond(400,{error:'Periksa dan konfirmasi kesesuaian visual terlebih dahulu.'});
  const result=await publishFree(j,data.user.id,b.hash,typeof b.reviewedVersion==='string'?b.reviewedVersion:undefined);
  if(result==='stale')return respond(409,{error:'Produk atau foto utama berubah. Segarkan dan bandingkan ulang foto.'});
  if(result!=='published')return respond(409,{error:'Foto belum dapat diterbitkan: '+result+'. Foto asli tetap tersedia.'});
  return respond(200,await freeSnapshot());
 }
 if(['cover_status','cover_configure','cover_enqueue','cover_restore','cover_preview'].includes(b.action)){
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
   return respond(409,{error:'Generator lama dihentikan. Gunakan Lookbook katalog.'});
  }else{
   const r=await db.rpc('ootd_cover_restore',{target:b.product_id});if(r.error)throw Error('restore_failed');
   if(!['restored','unchanged'].includes(r.data))return respond(409,{error:'Foto asli belum dapat dipulihkan atau proses masih berjalan.'});
  }
  return respond(200,await coverSnapshot());
 }
 if(!uuid(b.product_id)||!uuid(b.job_id))return respond(400,{error:'Produk atau job tidak valid.'});const perm=await client.rpc('ootd_can_edit_product',{target:b.product_id});if(perm.error||perm.data!==true)return respond(403,{error:'Akses edit produk diperlukan.'});
 if(b.action!=='status')return respond(409,{error:'Generator lama dihentikan. Gunakan Lookbook katalog.'});
 const j=await job(b.job_id);if(j&&j.product_id!==b.product_id)return respond(403,{error:'Job tidak sesuai produk.'});
 return respond(200,{job:await view(j)});
 }catch{console.warn('ootd-cover: request_failed');return respond(503,{error:'Layanan cover belum tersedia.'});}
});
