export const maxProductPhotos=60,maxProductVideos=10;
export function productVideos(p:{video_paths?:string[]|null;video_path?:string|null}){return Array.isArray(p.video_paths)&&p.video_paths.length?[...new Set(p.video_paths)].slice(0,maxProductVideos):p.video_path?[p.video_path]:[];}
