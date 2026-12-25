export function trustedArchiveWorkflow(p:Record<string,unknown>,manual=false){
 const workflow='ootd-webid/ootd/.github/workflows/social-media.yml@refs/heads/main';
 return p.repository_id==='1474764182'&&p.repository==='ootd-webid/ootd'&&p.ref==='refs/heads/main'&&p.workflow_ref===workflow&&
  (p.job_workflow_ref===undefined||p.job_workflow_ref===workflow)&&(manual?p.event_name==='workflow_dispatch':['schedule','workflow_dispatch','push'].includes(String(p.event_name)));
}
export function archiveVideoKey(key:string){
 return /^asset:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}:video:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(key);
}
export function convertedQuality(quality:unknown){
 return quality==='original'?'converted_original':quality==='best_available'?'converted_best_available':null;
}
export function mp4Signature(b:Uint8Array){
 if(b.length<16||String.fromCharCode(...b.subarray(4,8))!=='ftyp')return false;
 const size=new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(0);
 const brand=String.fromCharCode(...b.subarray(8,12));
 return size>=16&&brand!=='qt  '&&brand!=='M4A ';
}

export function legacyStageFolder(key:string,snapshot:string){
 if(!archiveVideoKey(key)||!/^[a-f0-9]{64}$/.test(snapshot))throw Error('legacy_stage_invalid');
 const [,product,,asset]=key.split(':');
 const prefix='legacy-staging/'+product+'/'+asset+'.mp4';
 return {prefix,folder:prefix+'/'+snapshot};
}

const canonicalAsset=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function validatedArchiveAliases(value:unknown):ReadonlyMap<string,string>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('legacy_alias_invalid');
 const entries=Object.entries(value);
 const result=new Map<string,string>(),originals=new Set<string>();
 for(const [id,original] of entries){
  if(!canonicalAsset.test(id)||typeof original!=='string'||!canonicalAsset.test(original)||id===original||originals.has(original))throw Error('legacy_alias_invalid');
  result.set(id,original);originals.add(original);
 }
 for(const original of originals)if(result.has(original))throw Error('legacy_alias_chain');
 return result;
}
export function resolvedArchiveKey(product:string,asset:{kind:string;asset_id:string},aliases:ReadonlyMap<string,string>){
 const original=asset.kind==='video'?aliases.get(asset.asset_id):undefined;
 return 'asset:'+product+':'+asset.kind+':'+(original??asset.asset_id);
}
export function aliasArchiveIsOriginal(row:any,product:string,original:string){
 return row?.product_id===product&&row.archive_key==='asset:'+product+':video:'+original&&row.quality==='original'&&row.source_bucket==='ootd-media-masters'&&row.source_path===product+'/'+original+'-video-master'&&canonicalAsset.test(row.source_object_id??'')&&row.mime==='video/mp4'&&typeof row.verified_at==='string'&&row.verified_at.length>0&&/^[a-f0-9]{64}$/.test(row.sha256??'')&&Number.isSafeInteger(Number(row.bytes))&&Number(row.bytes)>0&&typeof row.drive_id==='string'&&row.drive_id.length>0;
}

export function legacyStageHashes(files:readonly {name:string}[]){
 if(files.length!==2)throw Error('legacy_stage_receipt_invalid');
 const backup=files.map(x=>x.name.match(/^rollback-([a-f0-9]{64})\.mp4$/)?.[1]).filter(Boolean);
 const candidate=files.map(x=>x.name.match(/^candidate-([a-f0-9]{64})\.mp4$/)?.[1]).filter(Boolean);
 if(backup.length!==1||candidate.length!==1)throw Error('legacy_stage_receipt_invalid');
 return {backup:backup[0]!,candidate:candidate[0]!};
}
export function legacyReplacementId(digest:string){
 if(!/^[a-f0-9]{64}$/.test(digest))throw Error('legacy_stage_invalid');
 return digest.slice(0,8)+'-'+digest.slice(8,12)+'-4'+digest.slice(13,16)+'-8'+digest.slice(17,20)+'-'+digest.slice(20,32);
}
