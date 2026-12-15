// A shared Reel must be selected by the publication claim, never by a request body.
export function storyBucket(q:{id?:unknown;asset_path?:unknown;kind?:unknown;platform?:unknown;shared_reel?:unknown}){
 const path=q.asset_path;
 if(typeof q.id!=='string'||!/^[a-f0-9-]{36}$/.test(q.id)||typeof path!=='string')return null;
 if(q.shared_reel!==undefined&&q.shared_reel!==null){
  if(q.kind!=='video'||(q.platform!=='facebook_reels'&&q.platform!=='instagram_reels')||
     q.shared_reel!==path||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.mp4$/.test(path))return null;
  return 'ootd-social-media';
 }
 const pattern=q.kind==='video'?/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.mp4$/:/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.jpg$/;
 return path.startsWith(q.id+'/')&&pattern.test(path)?'ootd-story-media':null;
}
