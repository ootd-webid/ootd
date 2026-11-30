import {useState,useRef,useEffect} from 'react';
import {requireAdmin} from './auth';
import {Icon,channels,type Platform} from './studio-icons';
type Caption={text:string;grounded:boolean};
export function AffiliateContent({product,affiliateUrl,initialPlatform='facebook'}:{product:string;affiliateUrl:string;initialPlatform?:Platform}){
 const [platform,setPlatform]=useState<Platform>(initialPlatform),[captions,setCaptions]=useState<Partial<Record<Platform,Caption>>>({}),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[search,setSearch]=useState(false),[publicLink,setPublicLink]=useState('');
 const active=useRef(true),lock=useRef(false),copyLock=useRef(false);
 const next=useRef<{channel:Platform;search:boolean;promise:Promise<Caption|null>}|null>(null);
 useEffect(()=>{active.current=true;void (async()=>{const sb=await requireAdmin();const r=await sb.from('products').select('slug,status').eq('id',product).is('deleted_at',null).single();if(active.current&&r.data?.status==='active')setPublicLink('https://ootd.web.id/?produk='+encodeURIComponent(r.data.slug));})().catch(()=>{});return()=>{active.current=false;};},[product]);
 async function requestCaption(channel:Platform,withSearch:boolean):Promise<Caption>{
  const sb=await requireAdmin();const {data:session}=await sb.auth.getSession();if(!session.session)throw Error('Sesi berakhir. Masuk kembali.');
  const endpoint=process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption';
  const r=await fetch(endpoint,{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+session.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({product_id:product,platform:channel,search:withSearch}),signal:AbortSignal.timeout(100000)});
  const result=await r.json();if(!r.ok||typeof result.text!=='string')throw Error(result.error||'Caption gagal dibuat.');
  return {text:result.text,grounded:result.grounded===true};
 }
 async function generate(channel:Platform){
  if(lock.current)return;lock.current=true;setBusy(true);setStatus('Membuat caption baru…');
  setCaptions(old=>({...old,[channel]:undefined}));
  try{
   const prepared=next.current;next.current=null;
   const ready=prepared?.channel===channel&&prepared.search===search?await prepared.promise:null;
   const result=ready??await requestCaption(channel,search);
   if(active.current){setCaptions(old=>({...old,[channel]:result}));setStatus('Versi baru siap disalin.');}
  }catch(e){if(active.current)setStatus(e instanceof Error?e.message:'Caption gagal dibuat.');}
  finally{lock.current=false;if(active.current)setBusy(false);}
 }
 async function copy(value:string,regenerate?:Platform){
  if(!value||copyLock.current||(regenerate&&lock.current))return;
  copyLock.current=true;
  try{await navigator.clipboard.writeText(value);if(!active.current)return;
   setStatus('Disalin ke clipboard.');
   if(regenerate){setCaptions(old=>({...old,[regenerate]:undefined}));void generate(regenerate);}
  }catch{setStatus('Clipboard tidak tersedia. Pilih dan salin teks secara manual.');}finally{copyLock.current=false;}
 }
 useEffect(()=>{void generate(initialPlatform);},[]);
 const current=captions[platform];
 // Prepare only one successor after a short dwell; server reserves it uniquely across admins.
 useEffect(()=>{if(!current||busy||search)return;const timer=window.setTimeout(()=>{if(!active.current||lock.current||next.current)return;next.current={channel:platform,search,promise:requestCaption(platform,search).catch(()=>null)};},3500);return()=>window.clearTimeout(timer);},[current,busy,platform,search]);
 const captionText=current?(platform==='facebook'&&affiliateUrl?current.text+'\n\n'+affiliateUrl:current.text):'';
 return <section id="affiliate-content" className="affiliate-content">
 <div className="caption-tabs">{channels.map(([id,label])=><button type="button" className="chip" key={id} aria-pressed={platform===id} disabled={busy} onClick={()=>{next.current=null;setPlatform(id);setStatus('');if(!captions[id])void generate(id);}}><Icon name={id}/>{label}</button>)}</div>
 <div className="caption-label"><strong>{platform==='comment'?'Hashtag komentar':platform==='facebook'?'Caption siap pakai (dengan link afiliasi)':'Caption siap pakai'}</strong>{platform==='shopee'&&<small>{captionText.length}/150 karakter</small>}</div>
 <textarea aria-label="Caption siap salin" readOnly rows={platform==='shopee'?3:5} value={captionText} placeholder={busy?'Menyiapkan versi unik…':'Caption belum tersedia. Klik buat ulang.'}/>
 <div className="caption-action-row"><button type="button" className="btn caption-copy" disabled={busy||!current} onClick={()=>current&&void copy(captionText,platform)}><Icon name="copy"/>Salin {platform==='comment'?'hashtag':'caption'}</button><button type="button" className="btn alt" aria-label="Buat ulang caption" disabled={busy} onClick={()=>void generate(platform)}><Icon name="refresh"/>Regenerasi</button></div>
 <div className="caption-meta"><small role="status">{status|| (current?.grounded?'Referensi web ditemukan':'Gemini AI · versi unik')}</small></div>
 <div className="caption-link"><strong>Link afiliasi</strong><div><input aria-label="Link afiliasi" readOnly value={affiliateUrl}/><button type="button" className="btn" disabled={!affiliateUrl} onClick={()=>void copy(affiliateUrl)}><Icon name="copy"/><span className="studio-sr">Salin link afiliasi</span></button></div>{publicLink&&<button type="button" className="caption-public" onClick={()=>void copy(publicLink)}>Salin link OOTD</button>}</div>
 <footer className="caption-footer"><button type="button" className="chip" disabled={busy} onClick={()=>{setPlatform('comment');if(!captions.comment)void generate('comment');}}><Icon name="comment"/>Hashtag komentar</button><label><input type="checkbox" checked={search} disabled={busy} onChange={e=>{next.current=null;setSearch(e.target.checked);}}/> Tren Google Search (opsional)</label><small>Shopee Video · maks. 150 karakter</small></footer>
 </section>;
}
