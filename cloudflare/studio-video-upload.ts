import {videoUploadLimit} from '../lib/video-policy';
import publicProject from '../config/public-project.json';
import {readBoundedBody} from '../lib/bounded-body';
import {upstreamFetch} from './upstream';
const origin='https://studio.ootd.web.id',limit=videoUploadLimit;
const pathPattern=/^\/api\/studio\/video-upload\/(ootd-media-masters|product-videos)\/([a-f0-9-]{36})\/([a-f0-9-]{36})(-video-master|\.(?:mp4|webm))$/;
const reply=(status:number,message:string)=>Response.json({statusCode:status,message},{status});
export async function studioVideoUpload(request:Request,fetcher:typeof fetch=upstreamFetch){
 const url=new URL(request.url),match=pathPattern.exec(url.pathname);
 if(url.origin!==origin||url.search||!match)return reply(404,'Upload route not found');
 if(request.method!=='POST')return reply(405,'Method not allowed');
 if(request.headers.get('origin')!==origin)return reply(403,'Access denied');
 const authorization=request.headers.get('authorization')??'';
 if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization)||authorization.length>8192)return reply(401,'Invalid session');
 const [,bucket,product,id,suffix]=match;
 if((bucket==='ootd-media-masters')!==(suffix==='-video-master'))return reply(400,'Invalid path');
 const mime=request.headers.get('content-type')??'';
 if(!['video/mp4','video/webm'].includes(mime)||(bucket==='product-videos'&&suffix!==(mime==='video/mp4'?'.mp4':'.webm')))return reply(415,'Unsupported media type');
 const size=request.headers.get('content-length');
 if(size!==null&&(!/^\d+$/.test(size)||Number(size)<1||Number(size)>limit))return reply(413,'Video size exceeds limit');
 const headers={Authorization:authorization,apikey:publicProject.publishableKey};
 try{
  // Validate membership before accepting media. The upstream upload itself
  // uses the exact same user token and enforces Storage RLS and MFA policies.
  const access=await fetcher(publicProject.url+'/rest/v1/rpc/ootd_studio_access',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:'{}',redirect:'manual',signal:AbortSignal.timeout(15000)});
  if(!access.ok)return reply(access.status===401?401:access.status===403?403:503,'Studio access could not be verified');
  if(await access.json()!==true)return reply(403,'Access denied');
  const body=await readBoundedBody(new Response(request.body,{headers:request.headers}),limit);
  if(!body||size!==null&&body.byteLength!==Number(size))return reply(413,'Invalid video size');
  const upstream=await fetcher(publicProject.url+'/storage/v1/object/'+bucket+'/'+product+'/'+id+suffix,{method:'POST',headers:{...headers,'Content-Type':mime,'Cache-Control':'max-age=3600','x-upsert':'false'},body,redirect:'manual',signal:AbortSignal.timeout(150000)});
  if(upstream.ok)return Response.json({ok:true});
  let status=upstream.status;
  if(status>=300&&status<400)return reply(502,'Storage redirect rejected');
  if(status===400){
   const data=await upstream.json().catch(()=>null) as {statusCode?:unknown;message?:unknown;error?:unknown}|null;
   const msg=[data?.message,data?.error].filter(x=>typeof x==='string').join(' ').toLowerCase(),code=Number(data?.statusCode);
   status=/row.level security|unauthori[sz]ed|forbidden|access denied/.test(msg)?403:/already exists|duplicate/.test(msg)?409:/mime type|unsupported media/.test(msg)?415:Number.isInteger(code)&&code>=400&&code<=599?code:400;
  }
  return reply(status,'Storage rejected upload');
 }catch{return reply(503,'Storage connection unavailable');}
}
