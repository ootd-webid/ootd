import {photoPaths,validOwnedVideo} from './media-edit';
export const masterBucket='ootd-media-masters';
export function photoMasterPath(product:string,photo:{id:string;url:string}){photoPaths(product,photo);return product+'/'+photo.id+'-photo-master';}
export function videoMasterPath(product:string,path:string){if(!validOwnedVideo(product,path))throw Error('Jalur video tidak valid.');return path.replace(/\.(mp4|webm)$/,'-video-master');}
const extensions:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/webm':'webm'};
export function mediaExtension(type:string){return extensions[type.split(';')[0].trim().toLowerCase()]??null;}
