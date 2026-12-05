import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';
import {type JournalArticle,journalHref} from '../lib/journal';
import {facebookNarrativeHashtags} from '../supabase/functions/ootd-social/meta-publisher';
const channels=['facebook','instagram','threads'] as const;
type Channel=typeof channels[number];
const names:Record<Channel,string>={facebook:'Facebook',instagram:'Instagram',threads:'Threads'};
export type DistributionRow={id:string;article_id:string;article_revision:number;channel:Channel;slot:string;caption:string;state:'planned'|'published'|'failed';remote_url:string|null};
export const distributionLabels={planned:'Terencana',published:'Terbit · dicatat manual',failed:'Gagal · perlu ditinjau'};
export function articleShareCaption(a:Pick<JournalArticle,'title'|'excerpt'|'slug'|'topic'>,channel:Channel){
 const url='https://ootd.web.id'+journalHref(a.slug)+'?src='+channel;
 const summary=a.excerpt.trim().replace(/\s+/g,' '),title=a.title.trim();
 const tags=facebookNarrativeHashtags(title+' '+summary).slice(0,3).join(' ');
 if(channel==='instagram')return title+'\n\n'+summary+'\n\nBaca artikel lengkap di Journal OOTD melalui tautan profil.\n\n'+tags;
 const suffix='\n\n'+url+'\n'+tags;
 const intro=channel==='threads'?title:title+'\n\n'+summary;
 return intro.slice(0,(channel==='threads'?500:2200)-suffix.length).trim()+suffix;
}
const localSlot=(v:string)=>new Date(Date.parse(v)+7*3600000).toISOString().slice(0,16);
const defaultSlot=()=>localSlot(new Date(Date.now()+3600000).toISOString());
function DistributionCard({article,channel,row,onSaved}:{article:JournalArticle;channel:Channel;row?:DistributionRow;onSaved:()=>void}){
 const [caption,setCaption]=useState(row?.caption??articleShareCaption(article,channel)),[slot,setSlot]=useState(row?localSlot(row.slot):defaultSlot),[remote,setRemote]=useState(row?.remote_url??''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const locked=row?.state==='published';
 const limit=channel==='threads'?500:2200;
 async function save(state:DistributionRow['state']){
  if(busy||locked||!slot||!caption.trim()||caption.length>limit)return;
  const host=channel==='threads'?/^https:\/\/(www\.)?threads\.(net|com)\//:channel==='instagram'?/^https:\/\/(www\.)?instagram\.com\//:/^https:\/\/(www\.)?facebook\.com\//;
  if(state==='published'&&(!host.test(remote)||/\s/.test(remote))){setMessage('Masukkan URL posting '+names[channel]+' yang sudah terbit.');return;}
  setBusy(true);setMessage('');
  try{const db=await requireAdmin(),value={article_id:article.id,article_revision:article.revision,channel,caption:caption.trim(),slot:slot+':00+07:00',state,remote_url:state==='published'?remote:null};const r=await (row?db.from('ootd_journal_distribution').update(value).eq('id',row.id).eq('state',row.state):db.from('ootd_journal_distribution').insert(value)).select('id').maybeSingle();if(r.error||!r.data)throw Error('Catatan gagal disimpan atau revisi telah berubah.');setMessage('Catatan distribusi disimpan.');onSaved();}catch(e){setMessage(e instanceof Error?e.message:'Gagal menyimpan.');}finally{setBusy(false);}
 }
 return <details className="journal-distribution-card"><summary>{names[channel]} · {row?distributionLabels[row.state]:'Belum direncanakan'}</summary><label>Caption final {names[channel]}<textarea value={caption} onChange={e=>setCaption(e.target.value)} maxLength={limit} disabled={busy||locked}/></label><small>{caption.length}/{limit} karakter{channel==='instagram'?' · Tautan profil perlu diarahkan manual.':''}</small><label>Jadwal WIB<input type="datetime-local" value={slot} onChange={e=>setSlot(e.target.value)} disabled={busy||locked}/></label><div className="journal-actions"><button type="button" className="btn alt" onClick={()=>void navigator.clipboard.writeText(caption).then(()=>setMessage('Caption disalin.')).catch(()=>setMessage('Clipboard tidak tersedia.'))}>Salin caption</button>{!locked&&<><button type="button" className="btn alt" disabled={busy||!slot||!caption.trim()} onClick={()=>void save('planned')}>{row?.state==='failed'?'Rencanakan ulang':'Simpan rencana'}</button>{row&&<button type="button" className="btn alt" disabled={busy} onClick={()=>void save('failed')}>Tandai gagal</button>}</>}</div>{!locked?<><label>URL posting yang sudah terbit<input type="url" value={remote} onChange={e=>setRemote(e.target.value)} placeholder="https://…" disabled={busy}/></label><button className="btn" type="button" disabled={busy||!remote||!slot||!caption.trim()} onClick={()=>void save('published')}>Catat sudah terbit</button></>:<a href={row.remote_url??undefined} target="_blank" rel="noopener noreferrer">Lihat posting tercatat ↗</a>}{message&&<p role="status">{message}</p>}</details>;
}
export function JournalDistribution({article}:{article:JournalArticle}){
 const [rows,setRows]=useState<DistributionRow[]>([]),[busy,setBusy]=useState(true),[error,setError]=useState(''),[revision,refresh]=useState(0);
 useEffect(()=>{let live=true;setBusy(true);setError('');void(async()=>{try{const c=await requireAdmin();const r=await c.from('ootd_journal_distribution').select('id,article_id,article_revision,channel,slot,caption,state,remote_url').eq('article_id',article.id).order('article_revision',{ascending:false}).limit(90);if(r.error)throw r.error;if(live)setRows(r.data as DistributionRow[]);}catch{if(live)setError('Catatan distribusi belum dapat dimuat.');}finally{if(live)setBusy(false);}})();return()=>{live=false;};},[article.id,revision]);
 return <section className="journal-narration"><h3>Distribusi artikel</h3><small>Caption per kanal, jadwal WIB, dan riwayat revisi. Salin lalu terbitkan secara manual; menyimpan rencana tidak mengirim posting.</small>{busy?<p role="status">Memuat distribusi…</p>:error?<p role="status">{error} <button className="btn alt" type="button" onClick={()=>refresh(n=>n+1)}>Coba lagi</button></p>:<>{channels.map(channel=>{const row=rows.find(r=>r.article_revision===article.revision&&r.channel===channel);return <DistributionCard key={channel+':'+(row?.id??'new')+':'+(row?.state??'new')+':'+revision} article={article} channel={channel} row={row} onSaved={()=>refresh(n=>n+1)}/>;})}{rows.some(r=>r.article_revision!==article.revision)&&<details><summary>Riwayat revisi sebelumnya</summary>{rows.filter(r=>r.article_revision!==article.revision).map(r=><p key={r.id}>{names[r.channel]} · revisi {r.article_revision} · {distributionLabels[r.state]}{r.remote_url&&<> · <a href={r.remote_url} target="_blank" rel="noopener noreferrer">Posting ↗</a></>}</p>)}</details>}</>}</section>;
}
