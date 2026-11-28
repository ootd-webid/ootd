import 'server-only';
import {createHmac} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
export function metricsClient(){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY;
  return url&&key?createClient(url,key,{auth:{persistSession:false}}):null;
}
export async function recordEvent(req:Request,kind:'visit'|'click',product:string|null){
  const client=metricsClient(),secret=process.env.LOGIN_RATE_LIMIT_SECRET;
  if(!client||!secret)return;
  const ua=req.headers.get('user-agent')??'';
  const ipHeader=process.env.OOTD_TRUSTED_IP_HEADER;
  const ip=ipHeader?req.headers.get(ipHeader)?.split(',')[0].trim():null;
  if(!ip)return;
  const hash=createHmac('sha256',secret).update(['ootd-events',new Date().toISOString().slice(0,10),ip,ua].join('\0')).digest('hex');
  let host='';try{host=new URL(req.headers.get('referer')??'').hostname;}catch{}
  const src=new URL(req.url).searchParams.get('src')??host;
  const source=/^(instagram|ig)$|(^|\.)instagram\.com$/i.test(src)?'Instagram':/^tiktok$|(^|\.)tiktok\.com$/i.test(src)?'TikTok':/^(wa|whatsapp)$|(^|\.)whatsapp\.com$|^wa\.me$/i.test(src)?'WhatsApp':null;
  await client.rpc('ootd_log_event',{kind,product,visitor:hash,device_kind:/Android|iPhone|Mobile/i.test(ua)?'mobile':'desktop',source,host:host||null,bot:/bot|crawler|spider/i.test(ua)});
}
