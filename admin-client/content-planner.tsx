import {useEffect,useState} from 'react';
import {requireAdmin} from './auth';
import {plannerDurations,plannerConcepts,plannerEmotions,wordCount,type ContentPlan,type PlannerOptions} from '../supabase/functions/ootd-caption/content-planner';
import {Icon} from './studio-icons';
import './content-planner.css';

type Saved={id:string;created_at:string;plan:ContentPlan};
export function ContentPlanner({product}:{product:{id:string;name:string}}){
 const [duration,setDuration]=useState<PlannerOptions['duration']>(15);
 const [concept,setConcept]=useState<PlannerOptions['concept']>('story');
 const [emotion,setEmotion]=useState<PlannerOptions['emotion']>('casual');
 const [history,setHistory]=useState<Saved[]>([]),[selected,setSelected]=useState<Saved|null>(null);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[copied,setCopied]=useState('');
 function choose(item:Saved){setSelected(item);setDuration(item.plan.duration);setConcept(item.plan.concept);setEmotion(item.plan.emotion);setCopied('');}
 useEffect(()=>{let live=true;
  void (async()=>{try{
   const sb=await requireAdmin();
   const result=await sb.from('ootd_video_content_plans').select('id,created_at,plan').eq('product_id',product.id).order('created_at',{ascending:false}).limit(30);
   if(result.error)throw Error('Riwayat rencana belum dapat dibuka.');
   if(live){const rows=(result.data??[]) as Saved[];setHistory(rows);if(rows[0])choose(rows[0]);}
  }catch(e){if(live)setError(e instanceof Error?e.message:'Rencana tidak tersedia.');}
  finally{if(live)setLoading(false);}})();
  return()=>{live=false;};
 },[product.id]);
 async function generate(){
  if(busy||loading)return;
  setBusy(true);setError('');setCopied('');
  try{
   const sb=await requireAdmin();const {data}=await sb.auth.getSession();
   if(!data.session)throw Error('Sesi berakhir. Masuk kembali ke Studio.');
   const options:PlannerOptions={duration,concept,emotion,variant:((history[0]?.plan.variant??-1)+1)%1000001};
   const response=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'content_planner',product_id:product.id,options}),signal:AbortSignal.timeout(45000)});
   const result=await response.json();
   if(!response.ok||!result.item?.plan)throw Error(result.error||'Rencana belum dapat dibuat.');
   const item=result.item as Saved;setHistory(old=>[item,...old].slice(0,30));choose(item);
  }catch(e){setError(e instanceof Error?e.message:'Rencana belum dapat dibuat.');}
  finally{setBusy(false);}
 }
 async function copy(label:string,value:string){try{await navigator.clipboard.writeText(value);setCopied(label);setError('');}catch{setError('Clipboard tidak tersedia. Pilih dan salin teks secara manual.');}}
 const unchanged=selected?.plan.duration===duration&&selected.plan.concept===concept&&selected.plan.emotion===emotion;
 const plan=selected?.plan;
 return <section className="content-planner">
 <p className="planner-help">Rencanakan satu video dari foto asli produk. Gemini membuat klip 10 detik; narasi, musik, dan durasi akhir dibuat di CapCut.</p>
 <fieldset disabled={loading||busy} className="planner-settings">
 <legend>Rencana konten</legend>
 <label>Durasi akhir<div className="planner-durations">{plannerDurations.map(d=><button key={d} type="button" className="chip" aria-pressed={duration===d} onClick={()=>setDuration(d)}>{d} detik</button>)}</div></label>
 <label>Konsep<select value={concept} onChange={e=>setConcept(e.target.value as PlannerOptions['concept'])}>{Object.entries(plannerConcepts).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Emosi narator<select value={emotion} onChange={e=>setEmotion(e.target.value as PlannerOptions['emotion'])}>{Object.entries(plannerEmotions).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <button type="button" className="btn admin-primary" onClick={()=>void generate()}>{busy?'Menyusun & menyimpan…':unchanged?'Buat variasi baru':'Buat & simpan rencana'}</button>
 </fieldset>
 {loading&&<p role="status">Memuat rencana…</p>}
 {error&&<p role="alert" className="planner-error">{error}</p>}
 {history.length>0&&<label>Riwayat rencana<select disabled={busy} value={selected?.id??''} onChange={e=>{const item=history.find(x=>x.id===e.target.value);if(item)choose(item);}}>{history.map(item=><option key={item.id} value={item.id}>{new Date(item.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} · {item.plan.duration} dtk · {plannerEmotions[item.plan.emotion]}</option>)}</select></label>}
 {plan&&<><div className="planner-result-head"><strong>Rencana tersimpan</strong><small>{plan.duration} detik · {wordCount(plan.narration)} kata · {plannerEmotions[plan.emotion]}{plan.provider==='template'?' · Mode cadangan':''}</small></div>
 {!unchanged&&<p role="status">Pilihan baru belum diterapkan. Salinan di bawah tetap menggunakan rencana tersimpan sebelumnya.</p>}
 {[['Prompt storyboard',plan.storyboard,4],['Prompt video AI (10 detik)',plan.video,4],['Narasi CapCut',plan.narration,5],['Emosi narator',plan.emotionPrompt,3]].map(([label,value,rows])=><div className="planner-output" key={String(label)}><label>{label}<textarea readOnly rows={Number(rows)} value={String(value)}/></label><button type="button" className="btn alt" onClick={()=>void copy(String(label),String(value))}><Icon name="copy"/>{copied===label?'Disalin':'Salin '+label}</button></div>)}
 <details className="planner-editing"><summary>Panduan edit di CapCut</summary><p>{plan.editing}</p></details></>}
 </section>;
}
