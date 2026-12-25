import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@6.1.3';
import {publishedPreviewCleanup} from './lookbook-preview-cleanup.ts';
import {trustedArchiveWorkflow,archiveVideoKey,convertedQuality,mp4Signature,legacyStageFolder,validatedArchiveAliases,resolvedArchiveKey,aliasArchiveIsOriginal,legacyStageHashes,legacyReplacementId} from './video-mp4-policy.ts';
const env=(n:string)=>Deno.env.get(n)||'',named=(n:string)=>{try{return JSON.parse(env(n)).default||'';}catch{return '';}};
const url=env('SUPABASE_URL'),pub=named('SUPABASE_PUBLISHABLE_KEYS')||env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY'),secret=named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY');
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const db=createClient(url,secret,opts);
const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const extensions:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/webm':'webm','text/plain':'txt','application/json':'json'};
const clean=(v:unknown)=>String(v??'').replace(/[\u0000-\u001f\u007f/\\]/g,' ').trim().slice(0,180)||'Tanpa nama';
const sha=async(b:Blob)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer()))).map(n=>n.toString(16).padStart(2,'0')).join('');
const API='https://www.googleapis.com/drive/v3',UPLOAD='https://www.googleapis.com/upload/drive/v3/files',fields='id,name,mimeType,parents,trashed,size,sha256Checksum,appProperties,headRevisionId',FOLDER='application/vnd.google-apps.folder';
async function token(){
 const body=new URLSearchParams({client_id:env('GOOGLE_DRIVE_CLIENT_ID').trim(),client_secret:env('GOOGLE_DRIVE_CLIENT_SECRET').trim(),refresh_token:env('GOOGLE_DRIVE_REFRESH_TOKEN').trim(),grant_type:'refresh_token'});
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body,signal:AbortSignal.timeout(10000)});
 const t=await r.json().catch(()=>null);if(!r.ok||typeof t?.access_token!=='string')throw Error('oauth_'+r.status);
 if(t.scope&&!String(t.scope).split(' ').includes('https://www.googleapis.com/auth/drive.file'))throw Error('scope_invalid');return t.access_token as string;
}
function safeError(e:unknown){return e instanceof Error&&/^[a-z0-9_]{1,80}$/.test(e.message)?e.message:'archive_request_failed';}
class Drive{
 constructor(private access:string){}
 async call(path:string,init:RequestInit={},allow404=false){const headers=new Headers(init.headers);headers.set('Authorization','Bearer '+this.access);
 const r=await fetch(path,{...init,headers,signal:AbortSignal.timeout(20000)});if(allow404&&r.status===404)return null;if(!r.ok)throw Error('drive_http_'+r.status);return r;}
 async get(id:string){const r=await this.call(API+'/files/'+encodeURIComponent(id)+'?fields='+fields,{},true);return r?await r.json():null;}
 async row(key:string){const r=await db.from('ootd_drive_objects').select('*').eq('archive_key',key).maybeSingle();if(r.error)throw Error('ledger_read');return r.data;}
 async reserve(key:string,product:string|null){const old=await this.row(key);if(old)return old;
 const r=await this.call(API+'/files/generateIds?count=1&space=drive&type=files');const j=await r!.json();const id=j.ids?.[0];if(typeof id!=='string')throw Error('drive_id_missing');
 const ins=await db.from('ootd_drive_objects').upsert({archive_key:key,drive_id:id,product_id:product},{onConflict:'archive_key',ignoreDuplicates:true});if(ins.error)throw Error('ledger_reserve');
 const row=await this.row(key);if(!row)throw Error('ledger_missing');return row;}
 async save(key:string,values:Record<string,unknown>){const r=await db.from('ootd_drive_objects').update(values).eq('archive_key',key);if(r.error)throw Error('ledger_write');}
 async move(f:any,id:string,name:string,parent:string){const move=parent!=='root'&&!f.parents?.includes(parent);if(move||f.name!==name){const q=new URLSearchParams({fields});if(move){q.set('addParents',parent);if(f.parents?.length)q.set('removeParents',f.parents.join(','));}await this.call(API+'/files/'+encodeURIComponent(id)+'?'+q,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})});}}
 async folder(key:string,name:string,parent:string,product:string|null=null){const row=await this.reserve(key,product);let f=await this.get(row.drive_id);
 if(!f){const r=await this.call(API+'/files?fields='+fields,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:row.drive_id,name,mimeType:FOLDER,parents:[parent],appProperties:{ootdKey:key}})});f=await r!.json();}
 if(f.trashed||f.mimeType!==FOLDER||f.appProperties?.ootdKey!==key)throw Error('folder_identity_mismatch');
 await this.move(f,row.drive_id,name,parent);if(!row.verified_at)await this.save(key,{verified_at:new Date().toISOString(),mime:FOLDER});return row.drive_id as string;}
 async file(key:string,name:string,parent:string,blob:Blob,product:string|null,info:Record<string,unknown>={}){
 const hash=await sha(blob),row=await this.reserve(key,product);let f=await this.get(row.drive_id);
 if(f&&(f.trashed||f.appProperties?.ootdKey!==key||f.mimeType===FOLDER))throw Error('file_identity_mismatch');
 if(['original','converted_original'].includes(row.quality)&&info.quality==='best_available'&&row.verified_at){if(!f||f.sha256Checksum!==row.sha256||String(f.size)!==String(row.bytes))throw Error('original_archive_unavailable');return row;}
 if(!f||String(f.size)!==String(blob.size)||f.sha256Checksum!==hash){
 const boundary='ootd_'+crypto.randomUUID().replace(/-/g,'');
 const meta=f?{name,mimeType:blob.type,appProperties:{ootdKey:key}}:{id:row.drive_id,name,mimeType:blob.type,parents:[parent],appProperties:{ootdKey:key}};
 const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(meta)+'\r\n--'+boundary+'\r\nContent-Type: '+blob.type+'\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n']);
 const r=await this.call(UPLOAD+(f?'/'+encodeURIComponent(row.drive_id):'')+'?uploadType=multipart&fields='+fields,{method:f?'PATCH':'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});f=await r!.json();}
 if(!f||f.trashed||f.appProperties?.ootdKey!==key||String(f.size)!==String(blob.size)||f.sha256Checksum!==hash)throw Error('archive_checksum_mismatch');
 await this.move(f,row.drive_id,name,parent);
 if(row.sha256===hash&&row.source_object_id===info.source_object_id&&row.verified_at)return row;
 const values={...info,sha256:hash,bytes:blob.size,mime:blob.type,verified_at:new Date().toISOString()};await this.save(key,values);return {...row,...values};
 }
}
async function archiveAliases(target:string){
 const r=await db.rpc('ootd_legacy_video_archive_aliases',{target});
 if(r.error)throw Error('legacy_alias_read');
 return validatedArchiveAliases(r.data);
}
const allowed=(p:string,a:any)=>uuid(a.asset_id)&&['photo','video'].includes(a.kind)&&(
 a.source_bucket==='ootd-media-masters'&&a.source_path===p+'/'+a.asset_id+'-'+a.kind+'-master'||
 a.source_bucket==='fashion-images'&&a.kind==='photo'&&a.source_path===p+'/'+a.asset_id+'-1080.webp'||
 a.source_bucket==='product-videos'&&a.kind==='video'&&[p+'/'+a.asset_id+'.mp4',p+'/'+a.asset_id+'.webm'].includes(a.source_path));
function textData(s:any,media:any[]){const p=s.product;return ['DATA PRODUK OOTD','Nama: '+p.name,'Kategori: '+(s.category?.name??'Tanpa kategori'),'ID: '+p.id,'Status: '+p.status,'Harga: Rp'+p.price,'Marketplace: '+p.marketplace,'Link afiliasi: '+p.affiliate_url,'Halaman produk: https://ootd.web.id/?produk='+encodeURIComponent(p.slug??''),'Audiens: '+(p.audience??''),'Deskripsi / catatan: '+(p.note??''),'Ukuran: '+JSON.stringify(p.sizes??[]),'Warna: '+JSON.stringify(p.colors??[]),'Dibuat: '+p.created_at,'Diperbarui: '+p.updated_at,'','MEDIA (original = sumber asli; best_available = versi terbaik tersimpan; converted_original / converted_best_available = MP4 hasil konversi dengan revisi sumber dipertahankan)',...media.map(m=>m.archive_key+' | '+(m.quality??'belum tersedia')+' | '+(m.bytes??0)+' byte | https://drive.google.com/open?id='+m.drive_id)].join('\n');}
async function sync(target:string,drive:Drive,deadline:number){
 const r=await db.rpc('ootd_drive_snapshot',{target});if(r.error||!r.data?.product)throw Error('snapshot_missing');const s=r.data,p=s.product;
 const root=await drive.folder('root','OOTD MASTER DATABASE','root');
 const inactive=!!p.deleted_at||!['active','soldout'].includes(p.status);
 const category=await drive.folder(inactive?'category:inactive':'category:'+(s.category?.id??'uncategorized'),inactive?'Arsip Produk Nonaktif':clean(s.category?.name??'Tanpa kategori'),root);
 const productFolder=await drive.folder('product:'+target,clean(p.name),category,target);
 const list=await db.from('ootd_drive_objects').select('*').eq('product_id',target).like('archive_key','asset:%');if(list.error)throw Error('ledger_read');
 const archived=new Map<string,any>((list.data??[]).map(x=>[x.archive_key,x]));
 const aliases=await archiveAliases(target),keyFor=(a:{kind:string;asset_id:string})=>resolvedArchiveKey(target,a,aliases);
 const seen=new Set<string>();
 for(const a of s.assets){
  const key=keyFor(a),original=a.kind==='video'?aliases.get(a.asset_id):undefined;
  if(seen.has(key))throw Error('legacy_alias_duplicate');seen.add(key);
  if(original&&(!aliasArchiveIsOriginal(archived.get(key),target,original)||a.quality!=='best_available'||a.web_path!==target+'/'+a.asset_id+'.mp4'||a.source_path!==a.web_path||a.source_bucket!=='product-videos'))throw Error('legacy_alias_original_missing');
 }
 const pending=s.assets.filter((a:any)=>{const old=archived.get(keyFor(a));return !(old?.verified_at&&(['original','converted_original'].includes(old.quality)&&a.quality!=='original'||old.source_object_id===a.source_object_id));});
 const cache=new Map<string,string>();let count=0;
 for(const a of pending){if(count>=5||Date.now()>deadline-30000)break;
 if(!allowed(target,a)||!a.source_object_id)throw Error('source_missing');
 let folder=cache.get(a.folder);if(!folder){folder=await drive.folder('sub:'+target+':'+a.folder,a.folder,productFolder,target);cache.set(a.folder,folder);}
 const dl=await db.storage.from(a.source_bucket).download(a.source_path);if(dl.error||!dl.data||!dl.data.size||dl.data.size>25*1024*1024)throw Error('storage_read');
 const mime=String(a.metadata?.mimetype??dl.data.type).split(';')[0],ext=extensions[mime];if(!ext||!(a.kind==='photo'?mime.startsWith('image/'):mime.startsWith('video/')))throw Error('source_mime');
 if(a.metadata?.size!=null&&Number(a.metadata.size)!==dl.data.size)throw Error('source_size_mismatch');
 const blob=new Blob([dl.data],{type:mime}),key=keyFor(a),name=(a.kind==='photo'?'Foto':'Video')+' - '+a.asset_id+(a.quality==='best_available'?' - Versi tersimpan':'')+'.'+ext;
 const row=await drive.file(key,name,folder,blob,target,{quality:a.quality,source_bucket:a.source_bucket,source_path:a.source_path,source_object_id:a.source_object_id});archived.set(key,row);count++;
 }
 const media=Array.from(archived.values()).filter(m=>m.verified_at).map(({archive_key,drive_id,quality,sha256,bytes,mime,source_path,source_bucket,source_object_id,verified_at})=>({archive_key,drive_id,quality,sha256,bytes,mime,source_path,source_bucket,source_object_id,verified_at})).sort((a,b)=>a.archive_key.localeCompare(b.archive_key));
 const complete=pending.length===count,manifest={schema_version:1,product:p,category:s.category,photos:s.photos,media,expected_media:s.assets.map((a:any)=>({key:keyFor(a),kind:a.kind,web_path:a.web_path,quality:archived.get(keyFor(a))?.quality??a.quality})),archive_complete:complete};
 await drive.file('data:'+target+':json','Data Produk.json',productFolder,new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'}),target);
 await drive.file('data:'+target+':txt','Data Produk.txt',productFolder,new Blob([textData(s,media)],{type:'text/plain'}),target);
 let purged=0;
 if(complete){
  const cfg=await db.from('ootd_drive_dispatch').select('purge_verified_masters').eq('id',true).single();
  if(cfg.error)throw Error('cleanup_setting_read');
  if(cfg.data.purge_verified_masters===true){
   for(const m of media){
    if(m.quality!=='original'||m.source_bucket!=='ootd-media-masters'||!m.source_path||!m.source_object_id||Date.now()>deadline-20000)continue;
    const [productId,filename,...extra]=String(m.source_path).split('/');
    if(productId!==target||extra.length||!/^[-0-9a-f]{36}-(photo|video)-master$/i.test(filename))throw Error('cleanup_path_invalid');
    // Reconfirm remote bytes, then exact current source identity. Never delete public derivatives.
    const f=await drive.get(m.drive_id);
    if(!f||f.trashed||f.appProperties?.ootdKey!==m.archive_key||f.sha256Checksum!==m.sha256||String(f.size)!==String(m.bytes))throw Error('cleanup_remote_mismatch');
    const current=await db.rpc('ootd_drive_snapshot',{target});if(current.error)throw Error('cleanup_snapshot');
    const same=current.data?.assets?.find((a:any)=>a.source_bucket==='ootd-media-masters'&&a.source_path===m.source_path&&a.source_object_id===m.source_object_id);
    if(!same)continue;
    const removed=await db.storage.from('ootd-media-masters').remove([m.source_path]);if(removed.error)throw Error('cleanup_failed');purged++;
   }
  }
 }
 return {complete,archived:count,total:media.length,product_id:target,purged};
}
const origin='https://studio.ootd.web.id';
function response(v:unknown,status=200,studio=false){return Response.json(v,{status,headers:{'Cache-Control':'no-store',...(studio?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})}});}
const workflowIssuer='https://token.actions.githubusercontent.com',workflowAudience='ootd-social-media-renditions-v1';
const workflowKeys=createRemoteJWKSet(new URL(workflowIssuer+'/.well-known/jwks'),{timeoutDuration:5000});
const videoMax=25*1024*1024;
async function authorizedWorkflow(req:Request,manual=false){
 const jwt=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
 if(req.headers.has('origin')||!jwt||jwt.length>8192)return false;
 try{const {payload}=await jwtVerify(jwt,workflowKeys,{issuer:workflowIssuer,audience:workflowAudience,algorithms:['RS256'],requiredClaims:['exp','iat','nbf'],maxTokenAge:'10m',clockTolerance:10});return trustedArchiveWorkflow(payload,manual);}catch{return false;}
}
async function boundedVideo(req:Request){
 const size=Number(req.headers.get('content-length'));
 if(req.headers.get('content-type')!=='video/mp4'||!Number.isInteger(size)||size<16||size>videoMax||!req.body)throw Error('video_size');
 const reader=req.body.getReader(),parts:Uint8Array<ArrayBuffer>[]=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>size){await reader.cancel();throw Error('video_size');}parts.push(new Uint8Array(value));}}
 finally{reader.releaseLock();}
 if(total!==size)throw Error('video_size');
 const blob=new Blob(parts,{type:'video/mp4'});
 if(!mp4Signature(new Uint8Array(await blob.slice(0,64).arrayBuffer())))throw Error('video_signature');
 return blob;
}

// Read-only legacy pilot. The web source is never replaced by this endpoint.
async function legacyOriginal(req:Request,action:string){
 const key=req.headers.get('x-ootd-archive-key')??'',expected=req.headers.get('x-ootd-archive-sha')??'';
 if(action==='legacy-list'){
  // Bounded metadata scan, not a migration queue. No raw IDs in runner logs.
  const r=await db.from('ootd_drive_objects').select('archive_key,product_id,source_path,source_object_id,sha256,bytes,verified_at')
   .eq('quality','original').eq('mime','video/mp4').eq('source_bucket','ootd-media-masters')
   .not('verified_at','is',null).like('archive_key','asset:%:video:%').order('archive_key').limit(100);
  if(r.error)throw Error('ledger_read');
  const jobs=[];const deadline=Date.now()+30000;
  for(const row of r.data??[]){
   if(Date.now()>deadline)throw Error('legacy_scan_timeout');
   if(!archiveVideoKey(row.archive_key)||!uuid(row.source_object_id)||!row.verified_at||!/^[a-f0-9]{64}$/.test(row.sha256??'')||
      !Number.isSafeInteger(Number(row.bytes))||Number(row.bytes)<16||Number(row.bytes)>videoMax)continue;
   const [,product,,asset]=row.archive_key.split(':');
   if(row.product_id!==product||row.source_path!==product+'/'+asset+'-video-master')continue;
   const p=await db.from('products').select('video_paths,video_path').eq('id',product).is('deleted_at',null).maybeSingle();
   if(p.error)throw Error('product_read');
   if(!p.data)continue;
   const paths=Array.isArray(p.data.video_paths)&&p.data.video_paths.length?p.data.video_paths:[p.data.video_path];
   const path=paths.find((v:unknown)=>v===product+'/'+asset+'.mp4'||v===product+'/'+asset+'.webm');
   if(!path)continue;
   const info=await db.storage.from('product-videos').info(path);
   if(info.error)continue;
   const bytes=Number(info.data?.size);
   if(!Number.isSafeInteger(bytes)||bytes<=5*1024*1024)continue;
   jobs.push({archive_key:row.archive_key,sha256:row.sha256,bytes:Number(row.bytes),web_bytes:bytes});
   if(jobs.length>=1)break;
  }
  return response({jobs});
 }
 if(action!=='legacy-read'||!archiveVideoKey(key)||!/^[a-f0-9]{64}$/.test(expected))return response({error:'video_key'},400);
 const drive=new Drive(await token()),row=await drive.row(key),[,product,,asset]=key.split(':');
 if(!row||row.product_id!==product||row.source_bucket!=='ootd-media-masters'||row.source_path!==product+'/'+asset+'-video-master'||
    row.quality!=='original'||row.mime!=='video/mp4'||!uuid(row.source_object_id)||!row.verified_at||row.sha256!==expected||
    !Number.isSafeInteger(Number(row.bytes))||Number(row.bytes)<16||Number(row.bytes)>videoMax)return response({error:'video_changed'},409);
 const remote=await drive.get(row.drive_id);
 if(!remote||remote.trashed||remote.appProperties?.ootdKey!==key||remote.mimeType!=='video/mp4'||remote.sha256Checksum!==expected||String(remote.size)!==String(row.bytes))throw Error('archive_checksum_mismatch');
 const r=await drive.call(API+'/files/'+encodeURIComponent(row.drive_id)+'?alt=media');
 if(!r)throw Error('archive_unavailable');
 const blob=await r.blob();
 if(blob.size!==Number(row.bytes)||await sha(blob)!==expected)throw Error('archive_checksum_mismatch');
 return new Response(blob,{headers:{'Content-Type':'video/mp4','Cache-Control':'no-store'}});
}
// Manual staging only: neither the catalog object nor its product pointer is mutated.
const stageBucket='ootd-media-masters',stageLimit=5*1024*1024;
async function stageSelection(key:string|null){
 const r=await db.rpc('ootd_legacy_video_stage_candidate',{target_key:key});
 if(r.error)throw Error('legacy_preflight_failed');
 const j=r.data;
 if(!j)return null;
 if(!archiveVideoKey(j.archive_key)||!uuid(j.web_object_id)||!uuid(j.master_object_id)||typeof j.web_version!=='string'||!j.web_version||
    typeof j.product_revision!=='string'||!/^[a-f0-9]{64}$/.test(j.sha256??'')||
    !Number.isSafeInteger(j.web_bytes)||j.web_bytes<=stageLimit||j.web_bytes>videoMax||
    !Number.isSafeInteger(j.master_bytes)||j.master_bytes<16||j.master_bytes>videoMax)throw Error('legacy_preflight_invalid');
 const [,product,,asset]=j.archive_key.split(':');
 if(j.web_path!==product+'/'+asset+'.mp4')throw Error('legacy_preflight_invalid');
 const snapshot=await sha(new Blob([JSON.stringify([j.archive_key,j.sha256,j.master_bytes,j.master_object_id,j.web_path,j.web_object_id,j.web_version,j.web_bytes,j.product_revision])]));
 return {...j,snapshot};
}
async function verifyPrivateStage(path:string,blob:Blob,hash:string){
 const bucket=db.storage.from(stageBucket);
 const uploaded=await bucket.upload(path,blob,{upsert:false,contentType:'video/mp4',cacheControl:'0'});
 // A lost response or conflict is recoverable only by exact byte verification.
 const stored=await bucket.download(path);
 if(stored.error||!stored.data||stored.data.size!==blob.size||await sha(stored.data)!==hash)throw Error(uploaded.error?'legacy_stage_upload_failed':'legacy_stage_checksum_mismatch');
}
async function legacyStage(req:Request,action:string){
 if(!await authorizedWorkflow(req,true))return response({error:'workflow_auth'},403);
 if(action==='legacy-stage-list'){
  const j=await stageSelection(null);
  return response({jobs:j?[{archive_key:j.archive_key,sha256:j.sha256,bytes:j.master_bytes,web_bytes:j.web_bytes,snapshot:j.snapshot}]:[]});
 }
 const key=req.headers.get('x-ootd-archive-key')??'',expected=req.headers.get('x-ootd-archive-sha')??'',snapshot=req.headers.get('x-ootd-legacy-snapshot')??'',digest=req.headers.get('x-ootd-legacy-sha')??'';
 if(action!=='legacy-stage'||!archiveVideoKey(key)||![expected,snapshot,digest].every(s=>/^[a-f0-9]{64}$/.test(s)))return response({error:'legacy_stage_invalid'},400);
 const j=await stageSelection(key);
 if(!j||j.snapshot!==snapshot||j.sha256!==expected)return response({error:'legacy_candidate_changed'},409);
 const length=Number(req.headers.get('content-length'));
 if(!Number.isInteger(length)||length<16||length>stageLimit)return response({error:'video_size'},400);
 const candidate=await boundedVideo(req);
 if(candidate.size>stageLimit||await sha(candidate)!==digest)throw Error('legacy_candidate_checksum');
 // Confirm that the archived original is still the exact source verified by the runner.
 const drive=new Drive(await token()),row=await drive.row(key);
 if(!row||row.quality!=='original'||row.sha256!==expected||row.source_object_id!==j.master_object_id||Number(row.bytes)!==j.master_bytes)throw Error('legacy_master_changed');
 const remote=await drive.get(row.drive_id);
 if(!remote||remote.trashed||remote.appProperties?.ootdKey!==key||remote.mimeType!=='video/mp4'||remote.sha256Checksum!==expected||String(remote.size)!==String(j.master_bytes))throw Error('archive_checksum_mismatch');
 const old=await db.storage.from('product-videos').download(j.web_path);
 if(old.error||!old.data||old.data.size!==j.web_bytes||!mp4Signature(new Uint8Array(await old.data.slice(0,64).arrayBuffer())))throw Error('legacy_source_changed');
 const backup=new Blob([old.data],{type:'video/mp4'}),backupHash=await sha(backup);
 const current=await stageSelection(key);
 if(!current||current.snapshot!==snapshot)throw Error('legacy_candidate_changed');
 const {prefix,folder}=legacyStageFolder(key,snapshot);
 const existing=await db.storage.from(stageBucket).list(prefix,{limit:2});
 if(existing.error||existing.data.some(x=>x.name!==snapshot))throw Error('legacy_stage_already_exists');
 await verifyPrivateStage(folder+'/rollback-'+backupHash+'.mp4',backup,backupHash);
 // Never create a second candidate after an ambiguous result.
 const files=await db.storage.from(stageBucket).list(folder,{limit:4});
 if(files.error||files.data.some(x=>x.name!=='rollback-'+backupHash+'.mp4'&&x.name!=='candidate-'+digest+'.mp4'))throw Error('legacy_stage_already_exists');
 await verifyPrivateStage(folder+'/candidate-'+digest+'.mp4',candidate,digest);
 const final=await stageSelection(key);
 if(!final||final.snapshot!==snapshot)throw Error('legacy_candidate_changed');
 return response({staged:true,backup_bytes:backup.size,candidate_bytes:candidate.size,web_unchanged:true});
}

// One manually approved pilot. No upsert, no old-object deletion.
async function verifiedVideo(bucket:string,path:string,digest:string,limit:number){
 const r=await db.storage.from(bucket).download(path);
 if(r.error||!r.data||r.data.size<16||r.data.size>limit||!mp4Signature(new Uint8Array(await r.data.slice(0,64).arrayBuffer()))||await sha(r.data)!==digest)throw Error('legacy_video_receipt_changed');
 return new Blob([r.data],{type:'video/mp4'});
}
async function verifyLegacyMaster(key:string,expected?:string){
 const drive=new Drive(await token()),row=await drive.row(key),[,product,,asset]=key.split(':');
 if(!aliasArchiveIsOriginal(row,product,asset)||expected&&row.sha256!==expected)throw Error('legacy_master_changed');
 const remote=await drive.get(row.drive_id);
 if(!remote||remote.trashed||remote.appProperties?.ootdKey!==key||remote.mimeType!=='video/mp4'||remote.sha256Checksum!==row.sha256||String(remote.size)!==String(row.bytes))throw Error('archive_checksum_mismatch');
}
async function legacySwitch(req:Request,action:string){
 if(!await authorizedWorkflow(req,true))return response({error:'workflow_auth'},403);
 const status=await db.rpc('ootd_legacy_video_switch_status');
 if(status.error)throw Error('legacy_journal_read');
 const rollback=action==='legacy-rollback';
 let key:string,snapshot:string,backup:string,candidate:string,replacement:string,expected:any=null;
 if(rollback){
  const h=status.data;
  if(!h)return response({changed:false,code:'no_active_pilot'},409);
  key=h.archive_key;snapshot=h.stage_snapshot;backup=h.backup_sha;candidate=h.candidate_sha;replacement=h.new_asset;
  if(!archiveVideoKey(key)||!uuid(replacement)||![snapshot,backup,candidate].every(s=>/^[a-f0-9]{64}$/.test(s)))throw Error('legacy_journal_invalid');
 }else{
  if(status.data)return response({changed:false,code:'pilot_already_active'},409);
  const j=await stageSelection(null);
  if(!j)return response({changed:false,code:'no_candidate'},409);
  key=j.archive_key;snapshot=j.snapshot;
  const {folder}=legacyStageFolder(key,snapshot);
  const files=await db.storage.from(stageBucket).list(folder,{limit:3});
  if(files.error)throw Error('legacy_stage_missing');
  ({backup,candidate}=legacyStageHashes(files.data));
  replacement=legacyReplacementId(await sha(new Blob([snapshot+candidate])));
  const {snapshot:_snapshot,...receipt}=j;expected=receipt;
 }
 const [,product,,original]=key.split(':');
 if(original===replacement)throw Error('legacy_identity_conflict');
 const {folder}=legacyStageFolder(key,snapshot),oldPath=product+'/'+original+'.mp4',newPath=product+'/'+replacement+'.mp4';
 await verifyLegacyMaster(key,expected?.sha256);
 const saved=await verifiedVideo(stageBucket,folder+'/rollback-'+backup+'.mp4',backup,videoMax);
 const old=await verifiedVideo('product-videos',oldPath,backup,videoMax);
 if(saved.size!==old.size)throw Error('legacy_backup_changed');
 const next=await verifiedVideo(stageBucket,folder+'/candidate-'+candidate+'.mp4',candidate,stageLimit);
 if(!rollback){
  // An existing deterministic replacement may only be reused if bytes match.
  await db.storage.from('product-videos').upload(newPath,next,{upsert:false,contentType:'video/mp4',cacheControl:'3600'});
 }
 const live=await verifiedVideo('product-videos',newPath,candidate,stageLimit);
 if(live.size!==next.size)throw Error('legacy_candidate_changed');
 const result=await db.rpc('ootd_legacy_video_switch',{mode:rollback?'rollback':'promote',target_key:key,expected,replacement,snapshot_hash:snapshot,backup_hash:backup,candidate_hash:candidate});
 if(result.error)throw Error('legacy_switch_failed');
 if(result.data?.changed!==true)return response({changed:false,code:typeof result.data?.code==='string'?result.data.code:'legacy_switch_rejected'},409);
 return response({changed:true,mode:rollback?'rollback':'promote',old_bytes:old.size,new_bytes:live.size,old_retained:true});
}

async function normalizeArchive(req:Request,action:string){
 if(action==='legacy-promote'||action==='legacy-rollback')return await legacySwitch(req,action);
 if(action==='legacy-stage-list'||action==='legacy-stage')return await legacyStage(req,action);
 if(!await authorizedWorkflow(req))return response({error:'workflow_auth'},403);
 if(action==='legacy-list'||action==='legacy-read')return await legacyOriginal(req,action);
 if(action==='list'){
  const r=await db.from('ootd_drive_objects').select('archive_key,sha256,bytes').eq('mime','video/webm').not('verified_at','is',null).like('archive_key','asset:%:video:%').order('verified_at').limit(20);
  if(r.error)throw Error('ledger_read');
  return response({jobs:(r.data??[]).filter(r=>archiveVideoKey(r.archive_key)&&/^[a-f0-9]{64}$/.test(r.sha256??'')&&Number(r.bytes)>0&&Number(r.bytes)<=videoMax)});
 }
 const key=req.headers.get('x-ootd-archive-key')??'',expected=req.headers.get('x-ootd-archive-sha')??'';
 if(!archiveVideoKey(key)||!/^[a-f0-9]{64}$/.test(expected))return response({error:'video_key'},400);
 const drive=new Drive(await token()),row=await drive.row(key);
 if(!row||!row.verified_at||row.mime!=='video/webm'||row.sha256!==expected||row.product_id!==key.split(':')[1]||!convertedQuality(row.quality))return response({error:'video_changed'},409);
 const remote=await drive.get(row.drive_id);
 if(!remote||remote.trashed||remote.appProperties?.ootdKey!==key)throw Error('file_identity_mismatch');
 const already=remote.mimeType==='video/mp4'&&remote.appProperties?.ootdMp4From===expected&&!!remote.appProperties?.ootdSourceRevision&&/^[a-f0-9]{64}$/.test(remote.sha256Checksum??'');
 const sourceMatches=remote.mimeType==='video/webm'&&remote.sha256Checksum===expected&&String(remote.size)===String(row.bytes);
 if(!sourceMatches&&!already)throw Error('archive_checksum_mismatch');
 if(action==='read'){
  if(Number(remote.size)<1||Number(remote.size)>videoMax)throw Error('video_size');
  const r=await drive.call(API+'/files/'+encodeURIComponent(row.drive_id)+'?alt=media');
  if(!r)throw Error('archive_unavailable');
  const blob=await r.blob();if(blob.size!==Number(remote.size)||await sha(blob)!==remote.sha256Checksum)throw Error('archive_checksum_mismatch');
  return new Response(blob,{headers:{'Content-Type':remote.mimeType,'Cache-Control':'no-store'}});
 }
 if(action!=='write')return response({error:'action'},400);
 const blob=await boundedVideo(req),hash=await sha(blob);
 // Serialize changes with the existing product archive queue. The short lease
 // is only acquired at commit time; FFmpeg runs outside this critical section.
 const lease=crypto.randomUUID(),now=new Date().toISOString();
 const locked=await db.from('ootd_drive_queue').update({lease,lease_until:new Date(Date.now()+180000).toISOString()}).eq('product_id',row.product_id).or('lease_until.is.null,lease_until.lt.'+now).select('product_id').maybeSingle();
 if(locked.error||!locked.data)return response({error:'archive_busy'},409);
 try{
  const latest=await drive.row(key),f=await drive.get(row.drive_id);
  if(!latest||latest.mime!=='video/webm'||latest.sha256!==expected||!f||f.trashed||f.appProperties?.ootdKey!==key)throw Error('video_changed');
  const recovered=f.mimeType==='video/mp4'&&f.appProperties?.ootdMp4From===expected&&!!f.appProperties?.ootdSourceRevision&&f.sha256Checksum===hash&&Number(f.size)===blob.size;
  if(!recovered){
   if(f.mimeType!=='video/webm'||f.sha256Checksum!==expected||String(f.size)!==String(row.bytes)||!f.headRevisionId)throw Error('archive_checksum_mismatch');
   // Pin the source revision before overwriting the current file. Preserve the
   // Drive ID, folder, permissions and exact WebM bytes in revision history.
   const rev=await drive.call(API+'/files/'+encodeURIComponent(row.drive_id)+'/revisions/'+encodeURIComponent(f.headRevisionId)+'?fields=id,keepForever',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({keepForever:true})});
   if(!rev||(await rev.json()).keepForever!==true)throw Error('source_revision_not_pinned');
   const boundary='ootd_'+crypto.randomUUID().replace(/-/g,'');
   const meta={name:String(f.name).replace(/\.webm$/i,'')+'.mp4',mimeType:'video/mp4',appProperties:{...f.appProperties,ootdMp4From:expected,ootdSourceRevision:f.headRevisionId}};
   const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(meta)+'\r\n--'+boundary+'\r\nContent-Type: video/mp4\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n']);
   await drive.call(UPLOAD+'/'+encodeURIComponent(row.drive_id)+'?uploadType=multipart&fields='+fields,{method:'PATCH',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
  }
  const verified=await drive.get(row.drive_id);
  if(!verified||verified.trashed||verified.appProperties?.ootdKey!==key||verified.appProperties?.ootdMp4From!==expected||verified.mimeType!=='video/mp4'||!/\.mp4$/i.test(verified.name)||verified.sha256Checksum!==hash||Number(verified.size)!==blob.size)throw Error('archive_checksum_mismatch');
  const saved=await db.from('ootd_drive_objects').update({mime:'video/mp4',quality:convertedQuality(latest.quality),bytes:blob.size,sha256:hash,verified_at:new Date().toISOString()}).eq('archive_key',key).eq('sha256',expected).select('archive_key').maybeSingle();
  if(saved.error||!saved.data)throw Error('ledger_write');
  return response({converted:true,bytes:blob.size});
 }finally{
  const released=await db.from('ootd_drive_queue').update({lease:null,lease_until:null,next_at:new Date().toISOString()}).eq('product_id',row.product_id).eq('lease',lease);
  if(released.error)console.warn('ootd-drive: conversion_lease_release');
 }
}
// Only the authenticated production workflow can request an active worker lease.
async function socialMaster(req:Request) {
 const id=req.headers.get('x-ootd-media-job');
 const lease=req.headers.get('x-ootd-media-lease');
 if(!uuid(id)||!uuid(lease))return response({error:'job'},400);
 const job=await db.from('ootd_social_media_jobs').select('source_bucket,source_path')
  .eq('id',id).eq('lease',lease).eq('state','working').gt('lease_until',new Date().toISOString()).maybeSingle();
 if(job.error||!job.data)return response({error:'lease'},409);
 const [product,file]=job.data.source_path.split('/');
 const video=job.data.source_bucket==='product-videos';
 const asset=video?file?.replace(/\.(mp4|webm|mov)$/i,''):file?.replace(/-1080\.webp$/,'');
 if(!uuid(product)||!uuid(asset))return new Response(null,{status:204});
 const aliases=video?await archiveAliases(product):new Map<string,string>();
 const key=resolvedArchiveKey(product,{kind:video?'video':'photo',asset_id:asset},aliases);
 const result=await db.from('ootd_drive_objects').select('drive_id,sha256,bytes,mime,quality,verified_at')
  .eq('archive_key',key).eq('product_id',product).maybeSingle();
 if(result.error)throw Error('ledger_read');
 const row=result.data;
 if(!row?.verified_at||!['original','converted_original'].includes(row.quality)||
    !row.sha256||row.bytes>25*1024*1024||!row.mime?.startsWith(video?'video/':'image/'))
  return new Response(null,{status:204});
 const drive=new Drive(await token());
 const meta=await drive.get(row.drive_id);
 if(!meta||meta.trashed||meta.appProperties?.ootdKey!==key||meta.sha256Checksum!==row.sha256||
    Number(meta.size)!==Number(row.bytes))throw Error('master_mismatch');
 const source=await drive.call(API+'/files/'+encodeURIComponent(row.drive_id)+'?alt=media');
 if(!source)throw Error('master_missing');
 return new Response(source.body,{headers:{'Content-Type':row.mime,'Cache-Control':'no-store',
  'x-ootd-sha256':row.sha256,'x-ootd-bytes':String(row.bytes)}});
}

// Run only inside the authenticated archive workflow. No new endpoint or quota.
async function cleanupPublishedLookbooks(){
 const jobs=await db.from('ootd_free_lookbook_jobs').select('id,product_id,source_id,state,metrics').eq('state','published').is('metrics->>preview_cleaned_at',null).order('published_at').limit(24);
 if(jobs.error)throw Error('lookbook_cleanup_candidates');
 if(!jobs.data?.length)return 0;
 const drive=new Drive(await token()),media=db.storage.from('fashion-images'),staging=db.storage.from('ootd-media-masters');
 let cleaned=0;
 const deadline=Date.now()+30000;
 for(const j of jobs.data){
  if(cleaned>=4||Date.now()>deadline)break;
  try{
   const row=await drive.row('asset:'+j.product_id+':photo:'+j.id);
   const plan=publishedPreviewCleanup(j,row);if(!plan)continue;
   const remote=await drive.get(row.drive_id);
   if(!remote||remote.trashed||remote.appProperties?.ootdKey!==plan.key||remote.sha256Checksum!==plan.masterHash||Number(remote.size)!==plan.masterBytes)continue;
   const image=await db.from('product_images').select('id,url').eq('product_id',j.product_id).eq('id',j.id).eq('url',plan.detail).maybeSingle();
   if(image.error||!image.data)continue;
   const original=await db.from('product_images').select('id,url').eq('product_id',j.product_id).eq('id',j.source_id).eq('url',plan.source).maybeSingle();
   if(original.error||!original.data)continue;
   const checks=await Promise.all([[plan.source,plan.sourceHash],[plan.detail,plan.detailHash],[plan.thumbnail,plan.thumbnailHash]].map(async ([path,hash])=>{
    const file=await media.download(path);return !file.error&&!!file.data&&file.data.size>0&&file.data.size<=5*1024*1024&&await sha(file.data)===hash;
   }));
   if(!checks.every(Boolean))continue;
   // Only exact immutable temporary paths; never remove catalogue media, master, or rejected previews.
   const current=await db.from('ootd_free_lookbook_jobs').select('state,metrics').eq('id',j.id).eq('state','published').maybeSingle();
   if(current.error||!current.data||current.data.metrics?.master_sha256!==plan.masterHash)continue;
   const removed=await staging.remove(plan.paths);if(removed.error)continue;
   const mark=await db.from('ootd_free_lookbook_jobs').update({metrics:{...current.data.metrics,preview_cleaned_at:new Date().toISOString()}}).eq('id',j.id).eq('state','published');
   if(!mark.error)cleaned++;
  }catch(e){console.warn('ootd-drive: lookbook_cleanup_deferred '+safeError(e));}
 }
 return cleaned;
}

type RetiredFile={id:string;bucket_id:string;name:string;bytes:number};
async function archiveSocialBatch(){
 const batch=await db.rpc('ootd_social_archive_batch',{verified:false});
 if(batch.error)throw Error('archive_candidates');
 let saved=0,failed=0;
 const files:RetiredFile[]=batch.data;
 if(files.length){
  const drive=new Drive(await token());
  const root=await drive.folder('root','OOTD MASTER DATABASE','root');
  const folder=await drive.folder('social:folder','Arsip Media Sosial',root);
  for(const file of files){
   try{
    if(!uuid(file.id)||file.bytes>12*1024*1024||file.bytes<1)throw Error('archive_size');
    const source=await db.storage.from(file.bucket_id).download(file.name);
    if(source.error||source.data.size!==Number(file.bytes))throw Error('archive_source');
    const name=file.bucket_id+'-'+file.id+(file.name.endsWith('.mp4')?'.mp4':'.jpg');
    await drive.file('social:'+file.id,name,folder,source.data,null,{
     source_bucket:file.bucket_id,source_path:file.name,source_object_id:file.id
    });
    saved++;
   }catch{failed++;}
  }
 }
 // Recheck references and verify the object identity after the Drive transfer.
 const check=await db.rpc('ootd_social_archive_batch',{verified:true});
 if(check.error)throw Error('archive_recheck');
 for(const bucket of ['ootd-story-media','ootd-instagram-editorial']){
  const paths=(check.data as RetiredFile[]).filter(f=>f.bucket_id===bucket).map(f=>f.name);
  if(paths.length){
   const removed=await db.storage.from(bucket).remove(paths);
   if(removed.error)throw Error('archive_cleanup');
  }
 }
 const lookbookCleaned=await cleanupPublishedLookbooks().catch(()=>0);
 return response({saved,failed,lookbookCleaned,pending:files.length===12||check.data.length===12||lookbookCleaned===4});
}

Deno.serve(async req=>{
 const studio=req.headers.get('origin')===origin;
 if(req.method==='OPTIONS'&&studio)return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type','Vary':'Origin'}});
 if(req.method!=='POST')return response({error:'method'},405);
 const normalize=req.headers.get('x-ootd-archive-action');
 if(normalize==='social-master'||normalize==='social-archive'){
  if(!await authorizedWorkflow(req))return response({error:'workflow'},403);
  try{return normalize==='social-master'?await socialMaster(req):await archiveSocialBatch();}
  catch(e){return response({error:safeError(e)},503);}
 }
 if(normalize){try{return await normalizeArchive(req,normalize);}catch(e){return response({error:safeError(e)},503);}}
 const backupTicket=req.headers.get('x-ootd-backup-ticket');
 if(backupTicket!==null){
  if(req.headers.get('origin')||!uuid(backupTicket))return response({error:'forbidden'},403);
  const claim=await db.rpc('ootd_db_backup_claim',{run_ticket:backupTicket});
  if(claim.error)return response({error:'backup_claim_failed'},503);
  if(!claim.data)return response({state:'idle'});
  try{
   const snapshot=claim.data,day=String(snapshot.backup_day);
   if(snapshot.schema_version!==1||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day))throw Error('backup_schema');
   const names=['products','categories','product_images','journal_articles','meta_drafts','threads_drafts','media_archive'];
   const counts:Record<string,number>={};
   for(const n of names){if(!Array.isArray(snapshot[n]))throw Error('backup_schema');counts[n]=snapshot[n].length;}
   const blob=new Blob([JSON.stringify(snapshot)],{type:'application/json'});
   if(!blob.size||blob.size>8*1024*1024)throw Error('backup_size');
   const hash=await sha(blob),slot=new Date(day+'T00:00:00Z').getUTCDay();
   const drive=new Drive(await token()),root=await drive.folder('root','OOTD MASTER DATABASE','root');
   const folder=await drive.folder('backup:db','Database Recovery - 7 Daily Slots',root);
   const row=await drive.file('backup:db:'+slot,'Recovery '+slot+' - '+day+'.json',folder,blob,null);
   // Verify bytes by downloading the exact saved file, rather than trusting metadata alone.
   const saved=await drive.call(API+'/files/'+encodeURIComponent(row.drive_id)+'?alt=media');
   if(!saved)throw Error('backup_readback');
   const downloaded=await saved.blob();
   if(downloaded.size!==blob.size||await sha(downloaded)!==hash)throw Error('backup_checksum');
   const parsed=JSON.parse(await downloaded.text());
   if(parsed.backup_day!==day||parsed.restore_mode!=='manual_review_no_automatic_replay')throw Error('backup_readback_schema');
   const finish=await db.from('ootd_db_backup_runs').update({state:'ready',finished_at:new Date().toISOString(),bytes:blob.size,sha256:hash,counts,error_code:null}).eq('ticket',backupTicket).eq('state','working').select('day').maybeSingle();
   if(finish.error||!finish.data)throw Error('backup_finish');
   return response({state:'ready',bytes:blob.size,counts});
  }catch(e){
   const code=safeError(e);
   await db.from('ootd_db_backup_runs').update({state:'failed',finished_at:new Date().toISOString(),error_code:code}).eq('ticket',backupTicket).eq('state','working');
   return response({error:code},503);
  }
 }
 const ticket=req.headers.get('x-ootd-drive-ticket');
 if(ticket){
 if(req.headers.get('origin')||!uuid(ticket))return response({error:'unauthorized'},403);
 const claim=await db.rpc('ootd_drive_claim',{provided:ticket});if(claim.error||!claim.data)return response({state:'idle'});
 const {product_id,revision}=claim.data;let complete=false,problem:string|null=null;
 try{const result=await sync(product_id,new Drive(await token()),Date.now()+85000);complete=result.complete;return response(result);}
 catch(e){problem=safeError(e);console.warn('ootd-drive: '+problem);return response({error:problem},503);}
 finally{const finish=await db.rpc('ootd_drive_finish',{provided:ticket,target:product_id,processed_revision:revision,complete,problem});if(finish.error)console.warn('ootd-drive: finish_failed');}
 }
 if(!studio)return response({error:'forbidden'},403);
 try{
 const jwt=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];if(!jwt)return response({error:'unauthorized'},401,true);
 const client=createClient(url,pub,{...opts,global:{headers:{Authorization:'Bearer '+jwt}}});const u=await client.auth.getUser(jwt);if(u.error||u.data.user?.app_metadata?.role!=='admin')return response({error:'forbidden'},403,true);
 const b=await req.json();if(!uuid(b.product_id)||!uuid(b.asset_id)||!['photo','video'].includes(b.kind))return response({error:'invalid'},400,true);
 const permission=await client.rpc('ootd_team_owner');if(permission.error||permission.data!==true)return response({error:'forbidden'},403,true);
 const aliases=b.kind==='video'?await archiveAliases(b.product_id):new Map<string,string>();
 const original=b.kind==='video'?aliases.get(b.asset_id):undefined;
 const row=await db.from('ootd_drive_objects').select('archive_key,product_id,drive_id,mime,bytes,verified_at,quality,source_bucket,source_path,source_object_id,sha256').eq('archive_key',resolvedArchiveKey(b.product_id,b,aliases)).maybeSingle();
 if(original&&!aliasArchiveIsOriginal(row.data,b.product_id,original))return response({error:'not_archived'},404,true);
 if(row.error)return response({error:'ledger'},503,true);
 if(!row.data?.verified_at||!(row.data.quality==='original'||b.kind==='video'&&row.data.mime==='video/mp4'&&['converted_original','converted_best_available'].includes(row.data.quality))||!extensions[row.data.mime])return response({error:'not_archived'},404,true);
 const r=await fetch(API+'/files/'+encodeURIComponent(row.data.drive_id)+'?alt=media',{headers:{Authorization:'Bearer '+await token()},signal:AbortSignal.timeout(20000)});
 if(!r.ok||!r.body)return response({error:'archive_unavailable'},503,true);
 return new Response(r.body,{headers:{'Content-Type':row.data.mime,'Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Vary':'Origin'}});
 }catch{return response({error:'archive_unavailable'},503,true);}
});
