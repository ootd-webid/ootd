// Existing seven-day SQL candidate gate remains authoritative for age and path.
export function safeStoryCleanup(paths:string[],jobs:{asset_path:unknown;state:unknown;remote_id?:unknown;published_at?:unknown}[]):string[]{
 const protectedPaths=new Set(jobs.filter(j=>j.state!=='cancelled'&&!(j.state==='published'&&typeof j.remote_id==='string'&&j.remote_id.length>0&&typeof j.published_at==='string'&&Number.isFinite(Date.parse(j.published_at)))).map(j=>j.asset_path));
 return [...new Set(paths)].filter(p=>!protectedPaths.has(p));
}

export type ConfirmedStoryReference={asset_path:unknown;queue_id?:unknown;state:unknown;remote_id?:unknown;published_at?:unknown;updated_at?:unknown;render_until?:unknown};
const validDate=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))?Date.parse(v):NaN;
// Early cleanup is narrower than the seven-day orphan cleanup: all references
// must remain terminal and confirmed, and the receipt must still be aged.
export function confirmedStoryCleanup(paths:string[],jobs:ConfirmedStoryReference[],now=Date.now()){
 const cutoff=now-48*3600000;
 return [...new Set(paths)].filter(path=>{
  const refs=jobs.filter(j=>j.asset_path===path);
  return refs.length>0&&refs.every(j=>j.state==='published'&&j.queue_id===path.split('/')[0]&&typeof j.remote_id==='string'&&/^[0-9_]{1,100}$/.test(j.remote_id)&&validDate(j.published_at)<cutoff&&validDate(j.updated_at)<cutoff&&(j.render_until===null||validDate(j.render_until)<now));
 });
}

/** Only remove superseded paths that still pass the database receipt gate. */
export function supersededStoryCleanup(paths:string[],rechecked:string[],jobs:ConfirmedStoryReference[]):string[]{
 const confirmed=new Set(rechecked);
 const referenced=new Set(jobs.map(j=>j.asset_path));
 return [...new Set(paths)].filter(p=>confirmed.has(p)&&!referenced.has(p));
}
