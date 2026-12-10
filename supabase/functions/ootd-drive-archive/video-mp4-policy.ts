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
