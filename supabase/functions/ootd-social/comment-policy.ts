import {reviewIntent} from './engagement-intent.ts';
// Conservative local policy: no model prompts, no unverified commercial claims or personal advice.
export const replies=['Terima kasih, Kak! Senang bisa berbagi inspirasi.','Makasih, Kak! Semoga inspirasinya bermanfaat.','Terima kasih sudah mampir, Kak!'] as const;
export function commentDecision(raw:unknown,id:string){
 const text=typeof raw==='string'?raw.normalize('NFKC').trim():'';
 const intent=reviewIntent(text);
 const sensitive=intent==='sensitive'||intent==='complaint'||/https?:\/\/|www\.|(?:\d[\s-]*){7,}|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:tolong|refund|komplain|penipuan|penipu|scam|benci|bodoh|bangsat|anjing|kontak|alamat|wa|whatsapp|transfer|rekening|bunuh|sakit|obat|hamil)\b/i.test(text);
 const excerpt=sensitive?'[Komentar perlu diperiksa di platform]':text.slice(0,240);
 if(sensitive)return {reason:'sensitive',excerpt,proposal:null};
 if(/[?]|\b(?:harga|berapa|ukuran|size|stok|link|beli|ready|ongkir|bahan|warna|tersedia|order|pesan|checkout|dimana|mana)\b/i.test(text))return {reason:'question',excerpt,proposal:null};
 // Entire comment must be an unambiguous acknowledgement. Mixed, ironic or long comments stay manual.
 const positive=/^(?:terima kasih|terimakasih|makasih|thanks|thank you|bagus(?: banget)?|keren(?: banget)?|cantik(?: banget)?|suka(?: banget)?|masya ?allah)(?:\s+(?:kak|ka|min|admin))?[.!\s]*(?:[❤♥😍🥰👍✨😊🙏️\s]*)$/iu.test(text)&&text.length<=80;
 if(!positive)return {reason:'other',excerpt,proposal:null};
 const tone=/^(?:terima kasih|terimakasih|makasih|thanks|thank you)/iu.test(text)?'thanks':/^(?:bagus|keren|cantik|suka)/iu.test(text)?'compliment':'general';
 const pool=tone==='thanks'?['Sama-sama, Kak! Semoga bermanfaat.','Sama-sama, Kak. Senang bisa berbagi inspirasi!','Dengan senang hati, Kak!']:tone==='compliment'?['Makasih, Kak! Senang kalau inspirasinya cocok.','Terima kasih, Kak! Semoga jadi inspirasi untuk outfit berikutnya.','Senang Kakak suka! Terima kasih sudah mampir.']:replies;
 const variant=Array.from(id).reduce((n,c)=>(n+c.charCodeAt(0))%pool.length,0);
 return {reason:'positive',excerpt,proposal:pool[variant]};
}
export function commentIdentity(provider:string,c:Record<string,unknown>,ownId:string,ownUsername:string){
 const id=typeof c.id==='string'&&/^[0-9_]{1,100}$/.test(c.id)?c.id:null;
 const from=c.from&&typeof c.from==='object'?c.from as Record<string,unknown>:{};
 if(!id)return null;
 if(provider==='facebook'){
  if(typeof from.id!=='string'||!/^\d+$/.test(from.id)||from.id===ownId||c.can_comment!==true)return null;
 }else{
  const username=typeof c.username==='string'?c.username:from.username;
  if(typeof username!=='string'||!username||username.toLowerCase()===ownUsername.toLowerCase()||from.id===ownId||c.is_reply_owned_by_me===true)return null;
  if(provider==='threads'&&c.is_reply_owned_by_me!==false)return null;
 }
 const date=Date.parse(String(provider==='facebook'?c.created_time:c.timestamp));
 if(!Number.isFinite(date))return null;
 return {id,created:new Date(date).toISOString(),text:provider==='facebook'?c.message:c.text};
}
export const commentScopes:Record<string,{read:string[];write:string[]}>={
 facebook:{read:['pages_read_engagement','pages_read_user_content'],write:['pages_manage_engagement']},
 instagram:{read:['instagram_basic','instagram_manage_comments'],write:['instagram_manage_comments']},
 threads:{read:['threads_basic','threads_read_replies'],write:['threads_content_publish','threads_manage_replies']}
};
