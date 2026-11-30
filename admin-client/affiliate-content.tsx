import {useState,useRef,useEffect} from 'react';
import {requireAdmin} from './auth';
type Platform='facebook'|'instagram'|'tiktok'|'shopee'|'comment';
const channels:[Platform,string][]=[['facebook','Facebook'],['instagram','Instagram'],['tiktok','TikTok'],['shopee','Shopee Video'],['comment','Komentar']];
type Caption={text:string;grounded:boolean};
export function AffiliateContent({product,affiliateUrl}:{product:string;affiliateUrl:string}){
 const [platform,setPlatform]=useState<Platform>('facebook'),[captions,setCaptions]=useState<Partial<Record<Platform,Caption>>>({}),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[search,setSearch]=useState(true),[publicLink,setPublicLink]=useState('');
 const active=useRef(true),lock=useRef(false);
 useEffect(()=>{active.current=true;void (async()=>{const sb=await requireAdmin();const r=await sb.from('products').select('slug,status').eq('id',product).is('deleted_at',null).single();if(active.current&&r.data?.status==='active')setPublicLink('https://ootd.web.id/?produk='+encodeURIComponent(r.data.slug));})().catch(()=>{});return()=>{active.current=false;};},[product]);
 async function generate(channel:Platform){
  if(lock.current)return;lock.current=true;setBusy(true);setStatus('Membuat caption baru…');
  setCaptions(old=>({...old,[channel]:undefined}));
  try{
   const sb=await requireAdmin();const {data:session}=await sb.auth.getSession();if(!session.session)throw Error('Sesi berakhir. Masuk kembali.');
   const endpoint=process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption';
   const r=await fetch(endpoint,{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+session.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({product_id:product,platform:channel,search}),signal:AbortSignal.timeout(100000)});
   const result=await r.json();if(!r.ok||typeof result.text!=='string')throw Error(result.error||'Caption gagal dibuat.');
   if(active.current){setCaptions(old=>({...old,[channel]:{text:result.text,grounded:result.grounded===true}}));setStatus('Versi baru siap disalin.');}
  }catch(e){if(active.current)setStatus(e instanceof Error?e.message:'Caption gagal dibuat.');}
  finally{lock.current=false;if(active.current)setBusy(false);}
 }
 async function copy(value:string,regenerate?:Platform){
  if(!value||(regenerate&&lock.current))return;
  try{await navigator.clipboard.writeText(value);if(!active.current)return;
   setStatus('Disalin ke clipboard.');
   if(regenerate){setCaptions(old=>({...old,[regenerate]:undefined}));void generate(regenerate);}
  }catch{setStatus('Clipboard tidak tersedia. Pilih dan salin teks secara manual.');}
 }
 useEffect(()=>{void generate('facebook');},[]);
 const current=captions[platform];
 return <section id="affiliate-content" className="studio-panel affiliate-content">
 <div className="section-head"><h3>Konten afiliasi</h3><span className="muted">Gemini AI</span></div>
 <div className="chips affiliate-links"><button type="button" className="btn alt" disabled={!affiliateUrl} onClick={()=>void copy(affiliateUrl)}>Salin link afiliasi</button><button type="button" className="btn alt" disabled={!publicLink} onClick={()=>void copy(publicLink)}>Salin link OOTD</button></div>
 <div className="chips">{channels.map(([id,label])=><button type="button" className="chip" key={id} aria-pressed={platform===id} disabled={busy} onClick={()=>{setPlatform(id);setStatus('');if(!captions[id])void generate(id);}}>{label}</button>)}</div>
 <label className="check affiliate-search"><input type="checkbox" checked={search} disabled={busy} onChange={e=>setSearch(e.target.checked)}/>Pertimbangkan tren terkini (Google Search, memakai kuota API)</label>
 {current?<><textarea aria-label="Caption siap salin" value={current.text} readOnly rows={platform==='shopee'?3:5}/><div className="section-head"><small>{current.text.length}{platform==='shopee'?'/150':''} karakter · {current.grounded?'Referensi web ditemukan':'Keyword relevan, tren langsung belum terverifikasi'}</small></div></>:<textarea aria-label="Caption siap salin" readOnly rows={3} value="" placeholder={busy?'Menyiapkan versi unik…':'Caption belum tersedia. Klik Buat caption.'}/>}
 <div className="chips"><button type="button" className="btn" disabled={busy||!current} onClick={()=>current&&void copy(current.text,platform)}>Salin {platform==='comment'?'hashtag':'caption'}</button><button type="button" className="btn alt" disabled={busy} onClick={()=>void generate(platform)}>{busy?'Memproses…':current?'Buat ulang':'Buat '+(platform==='comment'?'hashtag':'caption')}</button></div>
 {status&&<p role="status" className="muted">{status}</p>}
 {platform!=='shopee'&&platform!=='comment'&&<button type="button" className="btn alt" disabled={busy||!current||!affiliateUrl} onClick={()=>current&&void copy(current.text+'\n\n'+affiliateUrl,platform)}>Salin caption + link afiliasi</button>}
 <small>Periksa isi, produk, dan ketentuan disclosure sebelum posting. Caption unik tidak menjamin jangkauan atau viralitas.</small>
 </section>;
}
