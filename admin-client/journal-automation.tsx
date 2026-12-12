import {useEffect,useState} from 'react';import {requireAdmin} from './auth';import {StudioModal} from './studio-modal';
import {journalReadiness,type JournalArticleState,type JournalAudioState} from '../lib/journal-readiness';
type Settings={enabled:boolean;auto_publish:boolean;publish_time:string;revision:number};
type Job={day:string;slot:string;state:string;provider:string|null;error_code:string|null;article_id:string|null;article_revision:number|null};
export function JournalAutomation(){
 const [articles,setArticles]=useState<JournalArticleState[]>([]),[audio,setAudio]=useState<JournalAudioState[]>([]),[retrying,setRetrying]=useState<string|null>(null);
 const [cfg,setCfg]=useState<Settings|null>(null),[jobs,setJobs]=useState<Job[]>([]),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false);
 async function load(initial=false){try{const c=await requireAdmin();const [s,j]=await Promise.all([c.from('ootd_journal_settings').select('enabled,auto_publish,publish_time,revision').eq('id',true).single(),c.from('ootd_journal_jobs').select('day,slot,state,provider,error_code,article_id,article_revision').order('day',{ascending:false}).limit(10)]);if(s.error||j.error||!s.data||typeof s.data.enabled!=='boolean'||typeof s.data.auto_publish!=='boolean'||typeof s.data.publish_time!=='string'||typeof s.data.revision!=='number'||!Array.isArray(j.data))throw Error('Pengaturan automasi tidak tersedia.');const ids=j.data.map(row=>row.article_id).filter((id):id is string=>typeof id==='string');
 const [articleRows,audioRows]=ids.length?await Promise.all([c.from('ootd_journal_articles').select('id,title,revision,narration_revision,status').in('id',ids),c.from('ootd_journal_audio_jobs').select('article_id,article_revision,state,error_code').in('article_id',ids)]):[{data:[],error:null},{data:[],error:null}];
 if(articleRows.error||audioRows.error)throw Error('Status artikel dan narasi belum dapat dimuat.');
 if(initial)setCfg(s.data as Settings);setJobs(j.data as Job[]);setArticles(articleRows.data as JournalArticleState[]);setAudio(audioRows.data as JournalAudioState[]);}catch(e){setMsg(e instanceof Error?e.message:'Gagal memuat.');}}
 useEffect(()=>{void load(true);const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load();},30000);return()=>window.clearInterval(timer);},[]);
 async function save(confirmed=false){if(!cfg||busy)return;if(cfg.auto_publish&&!confirmed){setConfirm(true);return;}setBusy(true);setMsg('');try{const c=await requireAdmin();const r=await c.from('ootd_journal_settings').update({enabled:cfg.enabled,auto_publish:cfg.auto_publish,publish_time:cfg.publish_time}).eq('id',true).eq('revision',cfg.revision).select('enabled,auto_publish,publish_time,revision').maybeSingle();if(r.error||!r.data)throw Error('Pengaturan gagal disimpan atau berubah. Muat ulang.');setCfg(r.data as Settings);setMsg('Pengaturan editorial disimpan.');void load();}catch(e){setMsg(e instanceof Error?e.message:'Gagal menyimpan.');}finally{setBusy(false);}}
 async function retryNarration(id:string){
 if(retrying)return;
 setRetrying(id);setMsg('');
 try{const client=await requireAdmin(),result=await client.rpc('ootd_journal_audio_retry',{target:id});
 if(result.error||result.data!==true)throw Error('Narasi tidak dapat diulang. Muat ulang status.');
 setMsg('Narasi masuk antrean ulang. Jadwal menunggu narasi revisi terbaru siap.');await load();
 }catch(error){setMsg(error instanceof Error?error.message:'Gagal mengulangi narasi.');}finally{setRetrying(null);}
 }
 return <section className="panel">{confirm&&<StudioModal title="Aktifkan penerbitan otomatis?" close={()=>setConfirm(false)}><p>Artikel dijadwalkan terbit setelah teks dan narasi revisi yang sama siap.</p><div className="chips"><button className="btn alt" onClick={()=>setConfirm(false)}>Batal</button><button className="btn" onClick={()=>{setConfirm(false);void save(true);}}>Simpan</button></div></StudioModal>}<div className="section-head"><h2>AI Editorial Engine</h2><small>1 artikel / hari · persiapan 3 hari</small></div>{cfg&&<div className="product-form"><label className="check"><input type="checkbox" checked={cfg.enabled} onChange={e=>setCfg({...cfg,enabled:e.target.checked})}/>Buat draft otomatis</label><label className="check"><input type="checkbox" checked={cfg.auto_publish} onChange={e=>setCfg({...cfg,auto_publish:e.target.checked})}/>Terbitkan otomatis setelah artikel dan narasi siap</label><label>Jam terbit WIB<input type="time" value={cfg.publish_time.slice(0,5)} onChange={e=>setCfg({...cfg,publish_time:e.target.value})}/></label><small>Groq untuk artikel · Gemini untuk narasi audio. Gunakan data katalog dan konteks kalender. Draft yang telah diedit tidak diterbitkan otomatis; lakukan review manual.</small><button className="btn" type="button" disabled={busy} onClick={()=>void save()}>Simpan automasi</button></div>}{msg&&<p role="status">{msg}</p>}{jobs.map(j=>{
 const article=articles.find(a=>a.id===j.article_id);
 const narration=audio.find(n=>n.article_id===article?.id&&n.article_revision===article.narration_revision);
 const label=journalReadiness(j,article,narration);
 return <div className="automation-event" key={j.day}>
 <strong>{j.day} · {new Date(j.slot).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'})} WIB</strong>
 {article&&<span>{article.title}</span>}
 <small>{label}{j.error_code?' · '+j.error_code:''}{narration?.state==='failed'&&narration.error_code?' · '+narration.error_code:''}</small>
 {j.state==='ready'&&article?.status==='draft'&&narration?.state==='failed'&&<button className="btn alt" type="button" disabled={retrying!==null} onClick={()=>void retryNarration(article.id)}>{retrying===article.id?'Mengantrekan…':'Coba ulang narasi'}</button>}
 </div>;
 })}</section>;
}
