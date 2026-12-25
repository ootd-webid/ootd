import {speechWavToMp3} from '../lib/planner-mp3';
import {useEffect,useRef,useState} from 'react';
import {requireAdmin} from './auth';
import {createContentPlan,plannerDurations,plannerConcepts,plannerEmotions,wordCount,validatePlannerOptions,type ContentPlan,type PlannerOptions,type PlannerProduct} from '../supabase/functions/ootd-caption/content-planner';
import {plannerVoices,type PlannerVoice} from '../supabase/functions/ootd-caption/planner-voice';
import {Icon} from './studio-icons';
import './content-planner.css';

const fields=[['storyboard','Prompt storyboard',4],['video','Prompt video AI (10 detik)',4],['narration','Narasi produk',5],['emotionPrompt','Emosi narator',3]] as const;
type Field=typeof fields[number][0];
const recommended:Record<PlannerOptions['concept'],PlannerOptions['emotion'][]>={story:['story','warm','casual'],product:['informative','elegant','curious'],tips:['casual','informative','cheerful'],relatable:['casual','playful','warm'],selling:['soft','elegant','energetic']};
function randomVariant(){return Math.floor(Math.random()*1000001);}
function nextOptions(previous:ContentPlan,auto:boolean):PlannerOptions{
 const variant=(previous.variant+1+Math.floor(Math.random()*10000))%1000001;
 const concepts=Object.keys(plannerConcepts) as PlannerOptions['concept'][];
 const concept=auto?concepts[(concepts.indexOf(previous.concept)+1+variant%(concepts.length-1))%concepts.length]:previous.concept;
 const choices=recommended[concept],emotion=auto?choices[variant%choices.length]:previous.emotion;
 return {duration:previous.duration,concept,emotion,variant};
}
function loadPlan(product:PlannerProduct){return createContentPlan(product,{duration:15,concept:'story',emotion:'casual',variant:randomVariant()});}
export function ContentPlanner({product}:{product:PlannerProduct}){
 const [plan,setPlan]=useState(()=>loadPlan(product));
 const [history,setHistory]=useState<ContentPlan[]>([]);
 const [used,setUsed]=useState<Field[]>([]),[copied,setCopied]=useState(''),[error,setError]=useState('');
 const [next,setNext]=useState<ContentPlan|null>(null),[auto,setAuto]=useState(true);
 const [audioStage,setAudioStage]=useState<'idle'|'preparing'|'generating'|'encoding'|'ready'|'error'>('idle'),[audioProgress,setAudioProgress]=useState(0),[audioError,setAudioError]=useState(''),[audioElapsed,setAudioElapsed]=useState(0);
 const [voice,setVoice]=useState<PlannerVoice>('Achird'),[audioBusy,setAudioBusy]=useState(false);
 const [audio,setAudio]=useState<{url:string;voice:PlannerVoice;variant:number;duration:number;actualDuration:number}|null>(null);
 const current=useRef(plan),nextRef=useRef<ContentPlan|null>(null),usedRef=useRef<Field[]>([]),alive=useRef(true),audioUrl=useRef(''),copyLock=useRef(false),audioLock=useRef(false),storageKey=useRef('');
 function cache(p:ContentPlan,h:ContentPlan[]){
  if(storageKey.current)try{sessionStorage.setItem(storageKey.current,JSON.stringify({plan:p,history:h.slice(0,12),used:usedRef.current,next:nextRef.current}));}catch{/* text still available */}
 }
 useEffect(()=>{
  alive.current=true;
  void (async()=>{try{
   const sb=await requireAdmin();const {data}=await sb.auth.getSession();
   if(!alive.current||!data.session)return;
   storageKey.current='ootd-planner-v3:'+data.session.user.id+':'+product.id;
   // Do not replace a plan already used while authentication was resolving.
   if(usedRef.current.length||nextRef.current||current.current!==plan)return;
   const stored=sessionStorage.getItem(storageKey.current);
   if(stored){const value=JSON.parse(stored);const options=validatePlannerOptions(value.plan);
    if(options&&typeof value.plan.narration==='string'&&typeof value.plan.video==='string'&&typeof value.plan.storyboard==='string'&&typeof value.plan.emotionPrompt==='string'){
     current.current=value.plan;setPlan(value.plan);setHistory(Array.isArray(value.history)?value.history.slice(0,12):[]);
     const previousUsed=Array.isArray(value.used)?fields.map(f=>f[0]).filter(k=>value.used.includes(k)):[];usedRef.current=previousUsed;setUsed(previousUsed);
     if(validatePlannerOptions(value.next)&&typeof value.next.narration==='string'&&typeof value.next.video==='string'&&typeof value.next.storyboard==='string'&&typeof value.next.emotionPrompt==='string'){nextRef.current=value.next;setNext(value.next);}
    }
   }
  }catch{/* Local copy remains available without a database table. */}})();
  return()=>{alive.current=false;if(audioUrl.current)URL.revokeObjectURL(audioUrl.current);};
 },[product.id]);
 function publish(p:ContentPlan){
  const old=current.current;current.current=p;setPlan(p);usedRef.current=[];setUsed([]);nextRef.current=null;setNext(null);setCopied('');
  setHistory(h=>{const updated=[old,...h.filter(x=>x.variant!==old.variant&&x.variant!==p.variant)].slice(0,12);cache(p,updated);return updated;});
 }
 async function request(action:string,target:ContentPlan,extra:Record<string,unknown>={},onSend?:()=>void){
  const sb=await requireAdmin();const {data}=await sb.auth.getSession();if(!data.session)throw Error('Sesi berakhir. Masuk kembali ke Studio.');
  const {duration,concept,emotion,variant}=target;
  onSend?.();
  const response=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action,product_id:product.id,options:{duration,concept,emotion,variant},...extra}),signal:AbortSignal.timeout(action==='content_planner_audio'?105000:45000)});
  const result=await response.json();if(!response.ok){if(action==='content_planner_audio'&&result.error==='Produk atau platform tidak valid.')throw Error('Layanan narasi belum sinkron. Muat ulang Studio atau hubungi admin.');throw Error(result.error||'Permintaan belum berhasil.');}return result;
 }
 function prepareNext(target:ContentPlan){
  if(nextRef.current)return nextRef.current;
  const options=nextOptions(target,auto),candidate=createContentPlan(product,options);
  nextRef.current=candidate;setNext(candidate);
  // Only text refills in the background; current bundle is never mutated.
  void request('content_planner_refill',candidate).then(result=>{
   const improved=result.item?.plan as ContentPlan|undefined;
   if(!alive.current||improved?.provider!=='gemini'||improved.variant!==candidate.variant)return;
   if(nextRef.current?.variant===candidate.variant&&current.current.variant===target.variant){nextRef.current=improved;setNext(improved);cache(current.current,history);}
   else if(current.current.variant===candidate.variant&&!usedRef.current.length&&!copyLock.current&&!audioLock.current){current.current=improved;setPlan(improved);setHistory(h=>{cache(improved,h);return h;});}
  }).catch(()=>{/* Next local bundle is ready even when Gemini is unavailable. */});
  return candidate;
 }
 function markUsed(key:Field,target:ContentPlan){
  if(current.current.variant!==target.variant)return;
  const candidate=prepareNext(target);
  const completed=[...new Set([...usedRef.current,key])];usedRef.current=completed;setUsed(completed);cache(target,history);
  if(completed.length===fields.length)publish(nextRef.current??candidate);
 }
 async function copy(key:Field,target:ContentPlan){
  if(copyLock.current)return;copyLock.current=true;
  try{await navigator.clipboard.writeText(target[key]);setCopied(key);setError('');markUsed(key,target);}
  catch{setError('Clipboard tidak tersedia. Pilih dan salin teks secara manual.');}finally{copyLock.current=false;}
 }
 async function copyAll(){
  if(copyLock.current)return;copyLock.current=true;const target=current.current;
  try{await navigator.clipboard.writeText(fields.map(([key,label])=>label+'\n'+target[key]).join('\n\n'));setError('');const candidate=prepareNext(target);publish(nextRef.current??candidate);}catch{setError('Clipboard tidak tersedia. Salin tiap teks secara manual.');}finally{copyLock.current=false;}
 }
 function change(options:Partial<PlannerOptions>){publish(createContentPlan(product,{duration:plan.duration,concept:plan.concept,emotion:plan.emotion,variant:randomVariant(),...options}));}
 useEffect(()=>{
  if(!audioBusy)return;const start=Date.now();setAudioElapsed(0);
  const timer=window.setInterval(()=>setAudioElapsed(Math.floor((Date.now()-start)/1000)),1000);
  return()=>window.clearInterval(timer);
 },[audioBusy]);
 async function makeAudio(){
  if(audioLock.current)return;audioLock.current=true;setAudioBusy(true);setAudioError('');setAudioStage('preparing');setAudioProgress(0);setAudioElapsed(0);
  const target=current.current,chosen=voice;
  try{
   const result=await request('content_planner_audio',target,{narration:target.narration,voice:chosen},()=>{if(alive.current)setAudioStage('generating');});
   if(typeof result.audio!=='string'||result.mime!=='audio/wav')throw Error('Audio belum tersedia.');
   if(!alive.current)return;
   setAudioStage('encoding');
   const raw=atob(result.audio),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
   const {mp3,duration}=await speechWavToMp3(bytes,f=>{if(alive.current)setAudioProgress(Math.round(f*100));},()=>!alive.current);
   if(!alive.current)return;
   const url=URL.createObjectURL(new Blob([mp3],{type:'audio/mpeg'}));
   if(audioUrl.current)URL.revokeObjectURL(audioUrl.current);audioUrl.current=url;
   setAudio({url,voice:chosen,variant:target.variant,duration:target.duration,actualDuration:duration});
   setAudioStage('ready');
   markUsed('narration',target);
  }catch(e){if(alive.current){setAudioStage('error');setAudioError(e instanceof Error?e.message:'Audio belum dapat dibuat.');}}
  finally{audioLock.current=false;if(alive.current)setAudioBusy(false);}
 }
 return <section className="content-planner">
 <p className="planner-help">Teks siap salin. Tidak membuat storyboard, foto, atau video di Studio. Audio hanya dibuat saat tombol narasi ditekan.</p>
 <fieldset disabled={audioBusy} className="planner-settings">
 <legend>Rencana konten</legend>
 <label>Durasi akhir<div className="planner-durations">{plannerDurations.map(d=><button key={d} type="button" className="chip" aria-pressed={plan.duration===d} onClick={()=>change({duration:d})}>{d} detik</button>)}</div></label>
 <label>Konsep<select value={plan.concept} onChange={e=>{const concept=e.target.value as PlannerOptions['concept'];change({concept,emotion:recommended[concept][0]});}}>{Object.entries(plannerConcepts).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Emosi narator<select value={plan.emotion} onChange={e=>change({emotion:e.target.value as PlannerOptions['emotion']})}>{Object.entries(plannerEmotions).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label className="planner-auto"><input type="checkbox" checked={auto} onChange={e=>{setAuto(e.target.checked);nextRef.current=null;setNext(null);}}/> Variasikan konsep dan emosi otomatis</label>
 </fieldset>
 <div className="planner-result-head"><strong>Rencana siap salin</strong><small>{plan.duration} detik · {wordCount(plan.narration)} kata · {plannerEmotions[plan.emotion]}</small></div>
 {error&&<p role="alert" className="planner-error">{error}</p>}
 <button type="button" className="btn alt" disabled={audioBusy} onClick={()=>void copyAll()}><Icon name="copy"/>Salin semua teks</button>
 {fields.map(([key,label,rows])=><div className="planner-output" key={key}><label>{label}<textarea readOnly rows={rows} value={plan[key]}/></label><button type="button" className="btn alt" disabled={audioBusy} onClick={()=>void copy(key,plan)}><Icon name="copy"/>{copied===key||used.includes(key)?'Disalin · salin lagi':'Salin '+label}</button></div>)}
 <section className="planner-settings">
 <strong>Narasi audio Gemini</strong>
 <label>Suara narator<select value={voice} disabled={audioBusy} onChange={e=>setVoice(e.target.value as PlannerVoice)}>{Object.entries(plannerVoices).map(([k,v])=><option key={k} value={k}>{k} · {v}</option>)}</select></label>
 <button type="button" className="btn admin-primary" disabled={audioBusy} onClick={()=>void makeAudio()}>{audioBusy?'Membuat narasi…':'Buat narasi sekarang'}</button>
 {audioBusy&&<div className="planner-audio-status" role="status" aria-live="polite"><div><strong>{audioStage==='preparing'?'Menyiapkan sesi…':audioStage==='encoding'?'Mengonversi ke MP3…':'Gemini sedang membuat suara…'}</strong><small>{audioStage==='encoding'?audioProgress+'%':audioElapsed+' detik'}</small></div>{audioStage==='encoding'?<progress max={100} value={audioProgress}/>:<progress max={100} aria-label="Proses pembuatan narasi"/>}<small>{audioStage==='encoding'?'Konversi di perangkat, tanpa API tambahan.':'Mohon tunggu. Audio akan muncul di sini setelah selesai.'}</small></div>}
 {audioError&&<p className="planner-error" role="alert">{audioError}</p>}
 {audioStage==='ready'&&<p className="planner-audio-ready" role="status">Narasi selesai — MP3 siap diunduh.</p>}
 {audio&&<div className="planner-output"><small>{audio.voice} · {audio.actualDuration.toFixed(1)} detik (target {audio.duration} detik){audio.variant!==plan.variant?' · rencana sebelumnya':''}</small><audio controls preload="metadata" src={audio.url}/><a className="btn alt planner-download" href={audio.url} download={'ootd-narasi-'+audio.variant+'-'+audio.voice+'.mp3'}><Icon name="download"/> Unduh MP3</a></div>}
 </section>
 {next&&<p role="status">Variasi berikutnya sudah siap. Rencana ini tetap sama hingga semua teks disalin agar narasi dan prompt tidak tertukar.</p>}
 <button type="button" className="btn alt" disabled={audioBusy} onClick={()=>publish(nextRef.current??createContentPlan(product,nextOptions(plan,auto)))}>Rencana berikutnya</button>
 {history.length>0&&<label>Rencana sebelumnya<select disabled={audioBusy} value="" onChange={e=>{const previous=history.find(h=>String(h.variant)===e.target.value);if(previous)publish(previous);}}><option value="">Pilih riwayat sesi ini</option>{history.map(h=><option key={h.variant} value={h.variant}>{h.duration} dtk · {plannerConcepts[h.concept]} · {plannerEmotions[h.emotion]} · {h.variant}</option>)}</select></label>}
 </section>;
}
