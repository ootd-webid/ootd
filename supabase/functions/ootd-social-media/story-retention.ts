// Existing seven-day SQL candidate gate remains authoritative for age and path.
export function safeStoryCleanup(paths:string[],jobs:{asset_path:unknown;state:unknown;remote_id?:unknown;published_at?:unknown}[]):string[]{
 const protectedPaths=new Set(jobs.filter(j=>j.state!=='cancelled'&&!(j.state==='published'&&typeof j.remote_id==='string'&&j.remote_id.length>0&&typeof j.published_at==='string'&&Number.isFinite(Date.parse(j.published_at)))).map(j=>j.asset_path));
 return [...new Set(paths)].filter(p=>!protectedPaths.has(p));
}
