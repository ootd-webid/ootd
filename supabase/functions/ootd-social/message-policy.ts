import {reviewIntent} from './engagement-intent.ts';
// Meta webhook input is untrusted, even after authenticating the sender.
const encoder=new TextEncoder();
const hex=(v:Uint8Array)=>Array.from(v,n=>n.toString(16).padStart(2,'0')).join('');
async function key(secret:string){return crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
export async function webhookToken(secret:string){return hex(new Uint8Array(await crypto.subtle.sign('HMAC',await key(secret),encoder.encode('ootd.meta.messaging.verify.v1'))));}
export async function webhookSignature(secret:string,raw:Uint8Array<ArrayBuffer>,signature:string|null){
 if(!signature||!/^sha256=[a-f0-9]{64}$/i.test(signature))return false;
 const bytes=Uint8Array.from(signature.slice(7).match(/../g)!,s=>parseInt(s,16));
 return crypto.subtle.verify('HMAC',await key(secret),bytes,raw);
}
export async function verifyChallenge(secret:string,url:URL){
 const p=url.searchParams,challenge=p.get('hub.challenge'),token=p.get('hub.verify_token');
 if(p.get('hub.mode')!=='subscribe'||!challenge||!token||!/^[0-9]{1,200}$/.test(challenge)||!/^[a-f0-9]{64}$/.test(token))return null;
 const bytes=Uint8Array.from(token.match(/../g)!,s=>parseInt(s,16));
 return await crypto.subtle.verify('HMAC',await key(secret),bytes,encoder.encode('ootd.meta.messaging.verify.v1'))?challenge:null;
}
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const id=(v:unknown):v is string=>typeof v==='string'&&/^[0-9]{1,100}$/.test(v);
export type Inbound={provider:'facebook'|'instagram';mid:string;sender:string;created:string;kind:'text'|'attachment'|'echo';body:string|null};
export function inboundMessages(payload:unknown,page:string,ig:string,now=Date.now()):Inbound[]{
 const p=obj(payload),provider=p.object==='page'?'facebook':p.object==='instagram'?'instagram':null;if(!provider||!Array.isArray(p.entry)||p.entry.length>1000)return [];
 const own=provider==='facebook'?page:ig,result:Inbound[]=[];
 for(const raw of p.entry){
  const e=obj(raw);if(e.id!==own||!Array.isArray(e.messaging))continue;
  for(const v of e.messaging){
   if(result.length>=1000)throw Error('batch_too_large');
   const m=obj(v),msg=obj(m.message),sender=obj(m.sender).id,recipient=obj(m.recipient).id,mid=msg.mid;
   if(!id(sender)||!id(recipient)||typeof mid!=='string'||!mid||mid.length>255||!/^[A-Za-z0-9_.:$=-]+$/.test(mid)||typeof m.timestamp!=='number'||!Number.isSafeInteger(m.timestamp)||m.timestamp>now+120000||m.timestamp<now-23*3600000)continue;
   if(msg.is_echo===true){
    if(sender===own&&recipient!==own)result.push({provider,mid,sender:recipient,created:new Date(m.timestamp).toISOString(),kind:'echo',body:null});
    continue;
   }
   if(recipient!==own||sender===own||sender===page||sender===ig||msg.is_deleted===true||msg.is_unsupported===true)continue;
   const body=typeof msg.text==='string'&&msg.text.trim()?msg.text.normalize('NFKC').trim():null;
   const kind=body&&body.length<=1000&&!msg.attachments&&!msg.reply_to?'text':'attachment';
   const redact=body&&(reviewIntent(body)==='sensitive'||reviewIntent(body)==='complaint'||/https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\d[\s-]*){7,}|\b(?:alamat|rekening|password|otp|pin|nomor hp|nik|ktp|refund|komplain|penipuan)\b/i.test(body));
   result.push({provider,mid,sender,created:new Date(m.timestamp).toISOString(),kind:redact?'attachment':kind,body:kind==='text'&&!redact?body:null});
  }
 }
 return result;
}
export type MessageDecision={reply:string|null;query:string|null;reason:string};
export function messageDecision(body:string|null):MessageDecision{
 const text=(body??'').trim();
 const intent=reviewIntent(text);
 if(intent==='sensitive'||intent==='complaint')return {reply:null,query:null,reason:'review_'+intent};
 if(/^(?:halo|hai|hi|hello|assalamualaikum|assalamu'alaikum|selamat (?:pagi|siang|sore|malam))(?:\s+kak)?[!.\s]*$/i.test(text))return {reply:'Halo, Kak! 😊 Lagi cari inspirasi outfit atau link produk tertentu? Sebutkan nama produknya, ya.',query:null,reason:'greeting'};
 if(/^(?:terima kasih|terimakasih|makasih|thanks|thank you)(?:\s+kak)?[!.\s]*$/i.test(text))return {reply:'Sama-sama, Kak! Semoga membantu 😊',query:null,reason:'thanks'};
 const q=text.match(/^(?:minta |boleh minta |kirim |cek )?link(?: produk)?\s+([\p{L}\p{N}][\p{L}\p{N} .-]{4,79})[?]?$/iu)?.[1]?.trim();
 if(q&&q.length>=5&&!/\b(?:ini|itu|tadi|yang mana|harga|stok|ukuran|warna|refund)\b/i.test(q))return {reply:null,query:q,reason:'product'};
 return {reply:null,query:null,reason:'review_'+intent};
}
export function productReply(name:unknown,link:unknown){
 if(typeof name!=='string'||!name.trim()||typeof link!=='string'||link.length>512)return null;
 try{const u=new URL(link);if(u.protocol!=='https:'||u.pathname==='/'||u.username||u.password||u.port||!['shopee.co.id','s.shopee.co.id','www.shopee.co.id','id.shp.ee'].includes(u.hostname))return null;}catch{return null;}
 return 'Ini link '+name.trim().slice(0,100)+' yang Kakak cari 👇\n'+link+'\nLink komisi. Detail, harga, dan stok terbaru bisa dicek di halaman produk, ya.';
}
