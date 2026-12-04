import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
const env=(n:string)=>Deno.env.get(n)||'',named=(n:string)=>{try{return JSON.parse(env(n)).default||'';}catch{return '';}};
const url=env('SUPABASE_URL'),pub=named('SUPABASE_PUBLISHABLE_KEYS')||env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY'),secret=named('SUPABASE_SECRET_KEYS')||env('SUPABASE_SECRET_KEY')||env('SUPABASE_SERVICE_ROLE_KEY');
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const db=createClient(url,secret,opts);
const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const extensions:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/webm':'webm','text/plain':'txt','application/json':'json'};
const clean=(v:unknown)=>String(v??'').replace(/[\u0000-\u001f\u007f/\\]/g,' ').trim().slice(0,180)||'Tanpa nama';
const sha=async(b:Blob)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer()))).map(n=>n.toString(16).padStart(2,'0')).join('');
const API='https://www.googleapis.com/drive/v3',UPLOAD='https://www.googleapis.com/upload/drive/v3/files',fields='id,name,mimeType,parents,trashed,size,sha256Checksum,appProperties',FOLDER='application/vnd.google-apps.folder';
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
 async file(key:string,name:string,parent:string,blob:Blob,product:string,info:Record<string,unknown>={}){
 const hash=await sha(blob),row=await this.reserve(key,product);let f=await this.get(row.drive_id);
 if(f&&(f.trashed||f.appProperties?.ootdKey!==key||f.mimeType===FOLDER))throw Error('file_identity_mismatch');
 if(row.quality==='original'&&info.quality==='best_available'&&row.verified_at){if(!f||f.sha256Checksum!==row.sha256||String(f.size)!==String(row.bytes))throw Error('original_archive_unavailable');return row;}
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
const assetKey=(p:string,a:{kind:string;asset_id:string})=>'asset:'+p+':'+a.kind+':'+a.asset_id;
const allowed=(p:string,a:any)=>uuid(a.asset_id)&&['photo','video'].includes(a.kind)&&(
 a.source_bucket==='ootd-media-masters'&&a.source_path===p+'/'+a.asset_id+'-'+a.kind+'-master'||
 a.source_bucket==='fashion-images'&&a.kind==='photo'&&a.source_path===p+'/'+a.asset_id+'-1080.webp'||
 a.source_bucket==='product-videos'&&a.kind==='video'&&[p+'/'+a.asset_id+'.mp4',p+'/'+a.asset_id+'.webm'].includes(a.source_path));
function textData(s:any,media:any[]){const p=s.product;return ['DATA PRODUK OOTD','Nama: '+p.name,'Kategori: '+(s.category?.name??'Tanpa kategori'),'ID: '+p.id,'Status: '+p.status,'Harga: Rp'+p.price,'Marketplace: '+p.marketplace,'Link afiliasi: '+p.affiliate_url,'Halaman produk: https://ootd.web.id/?produk='+encodeURIComponent(p.slug??''),'Audiens: '+(p.audience??''),'Deskripsi / catatan: '+(p.note??''),'Ukuran: '+JSON.stringify(p.sizes??[]),'Warna: '+JSON.stringify(p.colors??[]),'Ulasan: '+JSON.stringify(p.reviews??[]),'Dibuat: '+p.created_at,'Diperbarui: '+p.updated_at,'','MEDIA (original = sumber asli yang tersedia; best_available = versi terbaik tersimpan)',...media.map(m=>m.archive_key+' | '+(m.quality??'belum tersedia')+' | '+(m.bytes??0)+' byte | https://drive.google.com/open?id='+m.drive_id)].join('\n');}
async function sync(target:string,drive:Drive,deadline:number){
 const r=await db.rpc('ootd_drive_snapshot',{target});if(r.error||!r.data?.product)throw Error('snapshot_missing');const s=r.data,p=s.product;
 const root=await drive.folder('root','OOTD MASTER DATABASE','root');
 const inactive=!!p.deleted_at||!['active','soldout'].includes(p.status);
 const category=await drive.folder(inactive?'category:inactive':'category:'+(s.category?.id??'uncategorized'),inactive?'Arsip Produk Nonaktif':clean(s.category?.name??'Tanpa kategori'),root);
 const productFolder=await drive.folder('product:'+target,clean(p.name),category,target);
 const list=await db.from('ootd_drive_objects').select('*').eq('product_id',target).like('archive_key','asset:%');if(list.error)throw Error('ledger_read');
 const archived=new Map<string,any>((list.data??[]).map(x=>[x.archive_key,x]));
 const pending=s.assets.filter((a:any)=>{const old=archived.get(assetKey(target,a));return !(old?.verified_at&&(old.quality==='original'&&a.quality!=='original'||old.source_object_id===a.source_object_id));});
 const cache=new Map<string,string>();let count=0;
 for(const a of pending){if(count>=5||Date.now()>deadline-30000)break;
 if(!allowed(target,a)||!a.source_object_id)throw Error('source_missing');
 let folder=cache.get(a.folder);if(!folder){folder=await drive.folder('sub:'+target+':'+a.folder,a.folder,productFolder,target);cache.set(a.folder,folder);}
 const dl=await db.storage.from(a.source_bucket).download(a.source_path);if(dl.error||!dl.data||!dl.data.size||dl.data.size>25*1024*1024)throw Error('storage_read');
 const mime=String(a.metadata?.mimetype??dl.data.type).split(';')[0],ext=extensions[mime];if(!ext||!(a.kind==='photo'?mime.startsWith('image/'):mime.startsWith('video/')))throw Error('source_mime');
 if(a.metadata?.size!=null&&Number(a.metadata.size)!==dl.data.size)throw Error('source_size_mismatch');
 const blob=new Blob([dl.data],{type:mime}),key=assetKey(target,a),name=(a.kind==='photo'?'Foto':'Video')+' - '+a.asset_id+(a.quality==='best_available'?' - Versi tersimpan':'')+'.'+ext;
 const row=await drive.file(key,name,folder,blob,target,{quality:a.quality,source_bucket:a.source_bucket,source_path:a.source_path,source_object_id:a.source_object_id});archived.set(key,row);count++;
 }
 const media=Array.from(archived.values()).filter(m=>m.verified_at).map(({archive_key,drive_id,quality,sha256,bytes,mime,source_path,source_bucket,source_object_id,verified_at})=>({archive_key,drive_id,quality,sha256,bytes,mime,source_path,source_bucket,source_object_id,verified_at})).sort((a,b)=>a.archive_key.localeCompare(b.archive_key));
 const complete=pending.length===count,manifest={schema_version:1,product:p,category:s.category,photos:s.photos,media,expected_media:s.assets.map((a:any)=>({key:assetKey(target,a),kind:a.kind,web_path:a.web_path,quality:archived.get(assetKey(target,a))?.quality??a.quality})),archive_complete:complete};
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
Deno.serve(async req=>{
 const studio=req.headers.get('origin')===origin;
 if(req.method==='OPTIONS'&&studio)return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type','Vary':'Origin'}});
 if(req.method!=='POST')return response({error:'method'},405);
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
 const permission=await client.rpc('ootd_can_edit_product',{target:b.product_id});if(permission.error||permission.data!==true)return response({error:'forbidden'},403,true);
 const row=await db.from('ootd_drive_objects').select('drive_id,mime,bytes,verified_at,quality').eq('archive_key',assetKey(b.product_id,b)).maybeSingle();
 if(row.error)return response({error:'ledger'},503,true);
 if(!row.data?.verified_at||row.data.quality!=='original'||!extensions[row.data.mime])return response({error:'not_archived'},404,true);
 const r=await fetch(API+'/files/'+encodeURIComponent(row.data.drive_id)+'?alt=media',{headers:{Authorization:'Bearer '+await token()},signal:AbortSignal.timeout(20000)});
 if(!r.ok||!r.body)return response({error:'archive_unavailable'},503,true);
 return new Response(r.body,{headers:{'Content-Type':row.data.mime,'Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Vary':'Origin'}});
 }catch{return response({error:'archive_unavailable'},503,true);}
});
