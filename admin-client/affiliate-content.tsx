import {productCopy} from '../supabase/functions/ootd-social/product-copy';
import {useState,useRef,useEffect} from 'react';
import {commercialTag} from '../supabase/functions/ootd-caption/format';
import {requireAdmin} from './auth';
import {recordCopy,type CopyAction} from './activity';
import {Icon,channels,type Platform} from './studio-icons';
import {instagramEngagementComment} from '../supabase/functions/ootd-social/instagram-engagement';
import {type CaptionProduct,type ReadyCaptions} from '../supabase/functions/ootd-caption/ready-captions';

type Rotation=Partial<Record<Platform,number>>;
type DraftSession={rotation:Rotation;current:Partial<Record<Platform,string>>;refill:Partial<Record<Platform,string>>;pending:Set<Platform>};
export type CaptionSessions=Map<string,DraftSession>;
function getSession(sessions:CaptionSessions,product:CaptionProduct){
 const key=product.id+':'+(product.updated_at??product.name);
 let s=sessions.get(key);
 if(!s){s={rotation:{},current:{},refill:{},pending:new Set()};sessions.set(key,s);if(sessions.size>200)sessions.delete(sessions.keys().next().value!);}
 return s;
}
// A request is permitted only after a successful copy, never to open a dialog or switch tabs.
// Keep one spare per platform, bound concurrent work and use the local ready pack on all failures.
async function refill(sessions:CaptionSessions,s:DraftSession,product:CaptionProduct,channel:Platform,pack:ReadyCaptions){
 if(channel==='comment'||channel==='threads'||s.pending.has(channel)||s.refill[channel]||[...sessions.values()].reduce((n,x)=>n+x.pending.size,0)>=2)return;
 s.pending.add(channel);
 try{
  const sb=await requireAdmin();const {data:session}=await sb.auth.getSession();if(!session.session)return;
  const response=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+session.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({product_id:product.id,platform:channel}),signal:AbortSignal.timeout(35000)});
  if(!response.ok)return;
  const result=await response.json();
  if(typeof result.text!=='string')return;
  const body=result.text.replace(/#[\p{L}\p{N}_]+/gu,'').trim().replace(/(?:^|\n)\s*(?:Afiliasi|Iklan|Saya dapat menerima komisi\.)\s*$/i,'').trim();
  if(!body||/\b(?:afiliasi|affiliate|komisi)\b/i.test(body)||/https?:\/\/|www\.|\b(?:dijamin viral|pasti viral|terlaris|termurah|best seller|100% original|gratis ongkir|stok terbatas|diskon\s*\d)\b/i.test(body))return;
  const suffix='\n\n'+(pack[channel][0].match(/#[\p{L}\p{N}_]+/gu)??[]).filter(t=>!commercialTag(t)).join(' ');
  const limit=channel==='shopee'?150:channel==='tiktok'?500:channel==='instagram'?1500:2000;
  if(body.length+suffix.length>limit)return;
  const next=body+suffix;if(next!==s.current[channel]&&!pack[channel].includes(next))s.refill[channel]=next;
 }catch{/* The next local draft is already ready; no blocking or error toast. */}
 finally{s.pending.delete(channel);}
}
export function AffiliateContent({product,prepared,sessions,initialPlatform='shopee'}:{product:CaptionProduct;prepared:ReadyCaptions;sessions:CaptionSessions;initialPlatform?:Platform}){
 const [session]=useState(()=>getSession(sessions,product));
 const [platform,setPlatform]=useState<Platform>(initialPlatform),[revision,setRevision]=useState(0),[status,setStatus]=useState('');
 const active=useRef(true),copyLock=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const current=(id:Platform)=>session.current[id]??prepared[id][(session.rotation[id]??0)%prepared[id].length];
 function advance(channel:Platform){
  const previous=current(channel);
  const count=prepared[channel].length;
  let index=(session.rotation[channel]??0)+1;
  for(let i=0;i<count-1&&prepared[channel][index%count]===previous;i++)index++;
  session.rotation[channel]=index%count;
  const next=session.refill[channel];delete session.refill[channel];
  session.current[channel]=next&&next!==previous?next:prepared[channel][index%count];
  if(active.current)setRevision(n=>n+1);
 }
 async function copy(value:string,action:CopyAction,channel?:Platform){
  if(!value||copyLock.current)return;
  copyLock.current=true;
  try{
   await navigator.clipboard.writeText(value);
   if(channel){advance(channel);void refill(sessions,session,product,channel,prepared);}
   if(active.current)setStatus(channel?'Tersalin. Versi berikutnya siap.':'Tersalin.');
   void recordCopy(product.id,action).then(ok=>{if(!ok&&active.current)setStatus('Tersalin; riwayat belum tercatat.');});
  }catch{if(active.current)setStatus('Clipboard tidak tersedia. Pilih dan salin teks secara manual.');}
  finally{copyLock.current=false;}
 }
 const affiliateUrl=product.affiliate_url??'';
 const publicLink=product.status==='active'&&product.slug?'https://ootd.web.id/?produk='+encodeURIComponent(product.slug):'';
 const caption=current(platform),captionText=platform==='facebook'||platform==='threads'?productCopy(platform,caption,affiliateUrl,publicLink?product.slug:null):caption;
 const igComment=instagramEngagementComment(current('instagram'),product.id+':'+(session.rotation.instagram??0));
 return <section id="affiliate-content" className="affiliate-content" data-caption-revision={revision}>
 <div className="caption-tabs">{channels.map(([id,label])=><button type="button" className="chip" key={id} aria-pressed={platform===id} onClick={()=>{setPlatform(id);setStatus('');}}><Icon name={id}/>{label}</button>)}</div>
 <div className="caption-label"><strong>{platform==='comment'?'Hashtag komentar ('+caption.trim().split(/\s+/).filter(Boolean).length+')':platform==='threads'?'Caption video Threads':platform==='facebook'?'Caption Facebook Page':'Caption siap pakai'}</strong>{platform==='shopee'&&<small>{captionText.length}/150</small>}</div>
 <textarea aria-label="Caption siap salin" readOnly rows={platform==='shopee'?3:5} value={captionText}/>
 {platform==='instagram'&&<div className="caption-label"><label>Komentar Instagram<textarea readOnly rows={2} value={igComment}/></label><button type="button" className="btn alt" onClick={()=>void copy(igComment,'copy_caption')}>Salin komentar IG</button></div>}
 <div className="caption-action-row"><button type="button" className="btn caption-copy" disabled={!captionText} onClick={()=>void copy(captionText,(platform==='facebook'||platform==='threads')&&affiliateUrl?'copy_caption_link':'copy_caption',platform)}><Icon name="copy"/>Salin {platform==='comment'?'hashtag':'caption'}</button><button type="button" className="btn alt" aria-label="Buat ulang caption" onClick={()=>{advance(platform);setStatus('Variasi berikutnya siap.');}}><Icon name="refresh"/>Variasi lain</button></div>
 <div className="caption-meta"><small role="status">{status||'Siap disalin'}</small>{platform!=='comment'&&<small>Aktifkan label konten komersial saat mengunggah. Jika tidak tersedia, tampilkan penanda iklan yang jelas sesuai aturan platform.</small>}</div>
 <div className="caption-link"><strong>Link afiliasi</strong><div><input aria-label="Link afiliasi" readOnly value={affiliateUrl}/><button type="button" className="btn" disabled={!affiliateUrl} onClick={()=>void copy(affiliateUrl,'copy_link')}><Icon name="copy"/><span className="studio-sr">Salin link afiliasi</span></button></div>{publicLink&&<button type="button" className="caption-public" onClick={()=>void copy(publicLink,'copy_public_link')}>Salin link OOTD</button>}</div>
 </section>;
}
