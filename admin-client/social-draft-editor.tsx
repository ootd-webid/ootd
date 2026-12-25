import {recoveryLabel} from './publication-recovery-labels';
import {instagramEngagementComment} from '../supabase/functions/ootd-social/instagram-engagement';
import {makeCaption} from '../supabase/functions/ootd-social/meta-publisher';
import {draftReadiness} from './draft-readiness';
import {useEffect,useState} from 'react';
import {instagramBody} from '../supabase/functions/ootd-caption/format';
import {type Kind,kindNames} from '../supabase/functions/ootd-social/calendar';
export type PublicationReceipt={state:'queued'|'preparing'|'retry'|'sending'|'submitted'|'published'|'failed'|'uncertain';attempts:number;remote_id:string|null;published_at:string|null;error_code:string|null;comment_state:string;comment_verification_code?:string|null;comment_verified_at?:string|null;reconcile_code?:string|null;reconcile_checked_at?:string|null};
export const publicationLabels:Record<PublicationReceipt['state'],string>={queued:'Menunggu publikasi',preparing:'Menyiapkan media',retry:'Mencoba ulang',sending:'Mengirim ke Meta',submitted:'Diproses Meta',published:'Terbit',failed:'Gagal terbit',uncertain:'Perlu verifikasi Meta'};
const publicationErrors:Record<string,string>={meta_http_500_1:'Layanan Meta mengalami gangguan internal. Periksa status penerbitan sebelum mencoba kembali.',meta_network_error:'Koneksi ke Meta terputus. Periksa status sebelum menerbitkan ulang.',meta_response_invalid:'Respons Meta tidak dapat dikonfirmasi. Periksa status penerbitan terlebih dahulu.',instagram_container_expired:'Kontainer Instagram kedaluwarsa. Perlu pemeriksaan sebelum dijadwalkan kembali.',instagram_processing:'Instagram masih memproses media.',video_conversion_required:'Video WebM perlu salinan MP4.',social_rendition_pending:'Media khusus media sosial sedang disiapkan. Tunggu konversi selesai.',photo_conversion_required:'Foto perlu salinan JPEG yang kompatibel.',social_cover_required:'Cover sosial sesuai rasio belum siap.',instagram_comment_permission_required:'Izin komentar Instagram belum tersedia.',send_outcome_unknown:'Hasil pengiriman belum pasti. Jangan publikasikan ulang sebelum memeriksa Meta.',draft_changed:'Data atau jadwal berubah.',window_expired:'Batas waktu jadwal sudah lewat.',media_unavailable:'Media belum dapat diakses Meta.',unsupported_content_or_media:'Jenis konten belum didukung.'};
export type SocialDraft={id:string;platform:string;slot:string;product_id?:string|null;product_name:string;product_slug?:string|null;caption:string;affiliate_url:string;state:'draft'|'skipped'|'deleted';content_kind?:Kind;media_paths?:string[];revision?:number;edited_at?:string|null;archived_at?:string|null;comment_hashtags?:string[];publication?:PublicationReceipt|null;story?:{state:string;error_code:string|null;remote_id:string|null;published_at:string|null}|null};
type Media={path:string;type:'photo'|'video';url:string|null};
type Props={draft:SocialDraft;busy:boolean;enabled:boolean;connectionValid:boolean;onClose:()=>void;onAction:(action:string,body:Record<string,unknown>)=>Promise<boolean>;loadMedia:(id:string)=>Promise<{media:Media[];link_current?:boolean}>};
const stripTags=(text:string)=>text.replace(/#[\p{L}\p{N}_]+/gu,'').trim();
export function SocialDraftEditor({draft,busy,enabled,connectionValid,onClose,onAction,loadMedia}:Props){
 const [editing,setEditing]=useState(false),[deleting,setDeleting]=useState(false),[caption,setCaption]=useState(stripTags(draft.caption.split(draft.affiliate_url).join(''))),[paths,setPaths]=useState(draft.media_paths??[]),[media,setMedia]=useState<Media[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[copied,setCopied]=useState(false);
 const [loaded,setLoaded]=useState(false),[linkCurrent,setLinkCurrent]=useState(false),[refresh,setRefresh]=useState(0),[rescheduling,setRescheduling]=useState(false),[newSlot,setNewSlot]=useState(''),[now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
 const kind=draft.content_kind??(draft.platform.endsWith('_reels')?'reels':'photo'),single=kind!=='multi';
 useEffect(()=>{let active=true;setLoading(true);setLoaded(false);setError('');void loadMedia(draft.id).then(r=>{if(active){setMedia(r.media);setLinkCurrent(r.link_current===true);setLoaded(true);}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Media tidak tersedia.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[draft.id,loadMedia,refresh]);

 const body={id:draft.id,revision:draft.revision??0};
 const validCount=kind==='text'?paths.length===0:kind==='multi'?paths.length>=2&&paths.length<=10:paths.length===1;
 const validCaption=caption.trim().length>0&&caption.trim().length<=1800&&!/https?:\/\//i.test(caption);
 const lockedTags=[...new Set([...(draft.caption.match(/#[\p{L}\p{N}_]+/gu)??[]).filter(tag=>!/afiliasi|affiliate/i.test(tag)),'#afiliasi'])].join(' ');
 const isInstagram=draft.platform.startsWith('instagram_');
 const editedBody=(isInstagram?instagramBody(stripTags(caption)):stripTags(caption))+'\n\n'+lockedTags;
 let preview='',previewError='';
 try{preview=makeCaption({product_slug:draft.product_slug,platform:draft.platform,content_kind:kind,caption:editing?editedBody:draft.caption,affiliate_url:draft.affiliate_url,comment_hashtags:draft.comment_hashtags??[]});}catch{previewError='Caption belum valid untuk publikasi. Simpan perbaikan terlebih dahulu.';}
 const commentPreview=isInstagram?instagramEngagementComment(editing?editedBody:draft.caption,draft.id,!draft.product_id):'';
 function toggle(path:string){setPaths(old=>old.includes(path)?old.filter(x=>x!==path):single?[path]:[...old,path].slice(0,10));}
 function move(i:number,delta:number){setPaths(old=>{const next=[...old],j=i+delta;if(j<0||j>=next.length)return old;[next[i],next[j]]=[next[j],next[i]];return next;});}
 async function mutate(action:string,extra:Record<string,unknown>={}){if(await onAction(action,{...body,...extra})){setEditing(false);setDeleting(false);if(['delete_draft','reschedule_draft','archive_draft'].includes(action))onClose();}}
 const issues=draftReadiness({...draft,caption},kind,paths,media,loaded,linkCurrent,connectionValid,now);
 const overdue=Date.parse(draft.slot)<=now;
 const publication=draft.publication;
 if(publication&&['sending','submitted','published','uncertain'].includes(publication.state)){
  const label=publication.state==='uncertain'&&publication.reconcile_code==='provider_published'
   ? 'Meta mengonfirmasi penerbitan · ID posting belum tercatat'
   : publicationLabels[publication.state];
  const comment=publication.comment_state==='published'
   ? (({verified:'Dikonfirmasi melalui API',hidden:'Disembunyikan Instagram',mismatch:'Isi perlu ditinjau',unavailable:'ID diterima, belum terverifikasi'} as Record<string,string>)[publication.comment_verification_code??'']??'ID diterima Meta')
   : (({none:'Belum tercatat',pending:'Diproses',failed:'Gagal. Periksa izin komentar Meta.'} as Record<string,string>)[publication.comment_state]??'Perlu diperiksa');
  const storyLabels:Record<string,string>={rendering:'Menyiapkan media',ready:'Siap',preparing:'Memproses',sending:'Mengirim',published:'Terbit',failed:'Gagal',uncertain:'Perlu verifikasi',cancelled:'Dibatalkan'};
  const checkedAt=publication.reconcile_checked_at;
  return <div className="automation-confirm social-draft-editor">
   <div className="section-head"><strong>{draft.product_name}</strong><button type="button" className="btn alt" onClick={onClose}>Tutup</button></div>
   <strong>{kindNames[kind]} · {label}</strong>
   {publication.remote_id&&<small>ID Meta {publication.remote_id}</small>}
   {publication.published_at&&<small>{new Date(publication.published_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB</small>}
   {(publication.comment_state!=='none'||(isInstagram&&!!commentPreview&&publication.state==='published'))&&
    <small>Komentar Instagram · {comment}</small>}
   {draft.story&&<small>Story · {storyLabels[draft.story.state]??draft.story.state}{draft.story.error_code?' · '+draft.story.error_code:''}</small>}
   {publication.error_code&&<p role="status">{publicationErrors[publication.error_code]??publication.error_code}</p>}
   {publication.state==='uncertain'&&publication.reconcile_code&&(checkedAt||publication.reconcile_code!=='provider_published')&&<small role="status">
    {publication.reconcile_code!=='provider_published'&&(recoveryLabel[publication.reconcile_code]??'Perlu pemeriksaan admin')}
    {checkedAt&&(publication.reconcile_code==='provider_published'?'Dicek ':' · Dicek ')+new Date(checkedAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB'}
   </small>}
   <p>Konten ini dikunci untuk mencegah publikasi ganda.</p>
  </div>;
 }
 return <div className="automation-confirm social-draft-editor">
 <div className="section-head"><strong>{draft.product_name}</strong><button type="button" className="btn alt" onClick={onClose}>Tutup</button></div>
 {publication&&<p role="status"><strong>{publicationLabels[publication.state]}</strong>{publication.error_code?' · '+(publicationErrors[publication.error_code]??publication.error_code):''}</p>}
 <small>{kindNames[kind]} · {paths.length} media · {draft.edited_at?'Diedit manual':draft.state==='skipped'?'Dilewati':'Draf'}</small>
 <section aria-label="Kesiapan draf"><strong>{issues.length?'Perlu diperbaiki':'Lengkap untuk ditinjau'}</strong>{issues.length?<ul>{issues.map(issue=><li key={issue}>{issue}</li>)}</ul>:<p>Periksa isi dan hak penggunaan media sebelum publikasi.</p>}<button type="button" className="btn alt" disabled={loading||busy} onClick={()=>setRefresh(v=>v+1)}>Periksa ulang media</button>{loading&&<p role="status">Memeriksa produk dan media…</p>}</section>
 <section className="social-post-preview" aria-label={isInstagram?'Preview Instagram':'Preview Facebook'}>
 <strong>OOTD · {isInstagram?'Instagram':'Facebook'} · {kindNames[kind]}</strong><small>{editing?'Pratinjau edit · tag final mengikuti hasil simpan':'Caption final sesuai publisher'}</small>{previewError&&<p role="status">{previewError}</p>}
 <div className="social-preview-media">{paths.map((path,i)=>{const m=media.find(m=>m.path===path);return m?.url?<figure key={path}>{m.type==='photo'?<img src={m.url} alt={'Preview media '+(i+1)} onError={()=>setMedia(old=>old.map(v=>v.path===path?{...v,url:null}:v))}/>:<video src={m.url} controls playsInline preload="metadata" onError={()=>setMedia(old=>old.map(v=>v.path===path?{...v,url:null}:v))}/>}<figcaption>{i+1}/{paths.length}</figcaption></figure>:<p key={path}>Media {i+1} belum tersedia.</p>;})}</div><p className="social-preview-copy">{preview}</p>
 {isInstagram&&!!commentPreview&&<p className="social-preview-copy"><strong>Komentar Instagram</strong><br/>{commentPreview}</p>}
 </section>
 {overdue&&!editing&&<div className="automation-actions"><button type="button" className="btn" disabled={busy} onClick={()=>setRescheduling(v=>!v)}>Jadwalkan ulang</button>{!draft.archived_at&&<button type="button" className="btn alt" disabled={busy} onClick={()=>void mutate('archive_draft')}>Arsipkan</button>}</div>}
 {rescheduling&&!editing&&<form onSubmit={e=>{e.preventDefault();void mutate('reschedule_draft',{slot:newSlot+':00+07:00'});}}><label>Jadwal baru (WIB)<input type="datetime-local" aria-label="Jadwal baru (WIB)" value={newSlot} required disabled={busy} onChange={e=>setNewSlot(e.target.value)}/></label><p>Pilih slot mendatang yang sesuai kalender, platform, jenis konten, dan jeda produk. Isi draf dipertahankan.</p><button type="submit" className="btn" disabled={busy||!newSlot}>Simpan jadwal baru</button></form>}
 {editing?<><label>Caption<textarea aria-label="Edit caption" maxLength={1800} value={caption} disabled={busy} onChange={e=>setCaption(e.target.value)}/></label><small>{caption.length}/1800 · Hashtag dan tautan produk otomatis.</small>{kind!=='text'&&<><strong>Pilih media</strong>{loading?<p role="status">Memuat media…</p>:error?<p role="alert">{error}</p>:<div className="draft-media-grid">{media.map((m,i)=><button type="button" key={m.path} className="draft-media-option" aria-pressed={paths.includes(m.path)} disabled={busy} onClick={()=>toggle(m.path)}>{m.url?(m.type==='photo'?<img src={m.url} alt={'Foto '+(i+1)} loading="lazy"/>:<video src={m.url} preload="metadata" muted playsInline/>):<span>Media {i+1}</span>}<small>{m.type==='photo'?'Foto':'Video'} {i+1}{paths.includes(m.path)?' · '+(paths.indexOf(m.path)+1):''}</small></button>)}</div>}{paths.map((path,i)=><div key={path} className="draft-media-order"><small>Media {i+1} · {media.find(m=>m.path===path)?.type==='video'||kind==='reels'?'Video':'Foto'}</small>{!single&&<><button type="button" className="btn alt" disabled={busy||i===0} aria-label={'Naikkan media '+(i+1)} onClick={()=>move(i,-1)}>↑</button><button type="button" className="btn alt" disabled={busy||i===paths.length-1} aria-label={'Turunkan media '+(i+1)} onClick={()=>move(i,1)}>↓</button></>}<button type="button" className="btn alt" disabled={busy} onClick={()=>toggle(path)}>Lepas</button></div>)}</>}
 <small>{isInstagram?'Hashtag hanya di caption · komentar berupa ajakan atau pertanyaan':lockedTags.replace(/#[\p{L}\p{N}_]+/gu,t=>/afiliasi|affiliate/i.test(t)?'':t).trim()}</small><label>Pratinjau caption<textarea readOnly aria-label="Pratinjau caption" value={preview}/></label>
 <div className="automation-actions"><button className="btn" type="button" disabled={busy||loading||!validCount||!validCaption||!!previewError} onClick={()=>void mutate('edit_draft',{caption,media_paths:paths})}>Simpan draf</button><button className="btn alt" type="button" disabled={busy} onClick={()=>{setCaption(stripTags(draft.caption.split(draft.affiliate_url).join('')));setPaths(draft.media_paths??[]);setEditing(false);}}>Batal edit</button></div></>:<><textarea readOnly aria-label="Caption draf" value={preview}/><div className="automation-actions"><button type="button" className="btn" disabled={busy} onClick={()=>{setEditing(true);setDeleting(false);setCopied(false);setError('');}}>Edit draf</button><button type="button" className="btn alt" disabled={busy||!!previewError} onClick={()=>void navigator.clipboard.writeText(preview).then(()=>setCopied(true)).catch(()=>setError('Clipboard tidak tersedia.'))}>{copied?'Disalin':'Salin draf'}</button>{draft.state==='draft'?<button type="button" className="btn alt" disabled={busy} onClick={()=>void mutate('skip')}>Lewati</button>:<button type="button" className="btn alt" disabled={busy||!enabled||new Date(draft.slot).getTime()<=Date.now()} onClick={()=>void mutate('restore_draft')}>Pulihkan draf</button>}<button type="button" className="btn alt draft-delete" disabled={busy} onClick={()=>setDeleting(v=>!v)}>Hapus draf</button></div>{error&&<p role="alert">{error}</p>}</>}
 {isInstagram&&!!commentPreview&&<div><small>Komentar Instagram</small><textarea readOnly aria-label="Komentar Instagram" value={commentPreview}/><button type="button" className="btn alt" onClick={()=>void navigator.clipboard.writeText(commentPreview).then(()=>setCopied(true)).catch(()=>setError('Clipboard tidak tersedia.'))}>Salin komentar</button></div>}
 {deleting&&<div className="draft-delete-confirm" role="group" aria-label="Konfirmasi hapus draf"><p>Hapus draf ini? Slot ini tidak akan dibuat ulang otomatis. Media katalog tetap aman.</p><div className="automation-actions"><button type="button" className="btn alt" disabled={busy} onClick={()=>setDeleting(false)}>Batal</button><button type="button" className="btn draft-delete" disabled={busy} onClick={()=>void mutate('delete_draft')}>Ya, hapus draf</button></div></div>}
 </div>;
}
