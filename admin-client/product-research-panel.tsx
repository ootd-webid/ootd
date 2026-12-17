import {mergeVariants,measurements} from '../lib/research-tools';
import {requireAdmin} from './auth';
import {catalogSizes} from '../lib/catalog-sizes';
import {useRef,useState} from 'react';
import {describeProduct,researchProduct,type ResearchFact,type ResearchResult} from './auto-category';
const labels:Record<ResearchFact['kind'],string>={title:'Nama',brand:'Merek',shop:'Toko',category:'Kategori',material:'Bahan',texture:'Tekstur',pattern:'Motif',design:'Desain',size:'Ukuran',measurement:'Panduan ukuran',color:'Warna',price:'Harga',package:'Kelengkapan',care:'Perawatan'};
const statuses:Record<ResearchResult['link_status'],string>={not_requested:'Tidak dipilih',retrieved:'Bukti ditemukan',unavailable:'Belum terbaca',quota:'Batas kuota tercapai',not_configured:'Kunci riset belum tersedia',unresolved:'Identitas tautan belum ditemukan'};
type Fields={name:string;note:string;link:string;price:number;sizes:string;colors:string};
type Photo={id:string;url:string;src:string;alt:string};
export function ResearchEvidence({facts,photos=[]}:{facts:ResearchFact[];photos?:Photo[]}){
 if(!facts.length)return null;
 return <details className="studio-advanced" open><summary>Bukti riset ({facts.length})</summary><div className="market-review">{facts.map((f,i)=><div className="market-review-row" key={i}><span><strong>{labels[f.kind]}: {f.value}</strong><small>{f.source==='photo'?'OCR foto '+f.photo:f.source==='metadata'?'Metadata halaman':'Kutipan halaman (Gemini)'} · “{f.quote}”</small>{f.source==='photo'&&f.photo&&photos[f.photo-1]?.src&&<a href={photos[f.photo-1].src} target="_blank" rel="noreferrer">Lihat foto {f.photo}</a>}</span></div>)}</div></details>;
}
export function ProductResearchPanel({fields,photos,productId,disabled,busyChanged,apply}:{fields:Fields;photos:Photo[];productId?:string;disabled:boolean;busyChanged:(v:boolean)=>void;apply:(v:Partial<Fields>)=>void}){
 const [selected,setSelected]=useState<string[]>([]),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [proposal,setProposal]=useState<{result:ResearchResult;before:string;photos:Photo[]}|null>(null),[chosen,setChosen]=useState<string[]>([]);
 const lock=useRef(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const [expanded,setExpanded]=useState(false);
 const [localOnly,setLocalOnly]=useState(false);
 const localSizes=catalogSizes(fields.note);
 function reviewLocal(){
  setLocalOnly(true);setPrior([]);setChosen([]);setError('');setMessage('');
  setProposal({result:{facts:[],link_status:'not_requested',photo_status:'not_requested',canonical_url:null,title:null,price:null,sizes:[],colors:[],description:null},before:stamp,photos:[]});
 }
 function toggleReview(){
  const el=dialog.current;if(!el)return;
  el.close();
  if(expanded)el.show();else el.showModal();
  setExpanded(!expanded);
 }
 type Version={id:number;changed_at:string;previous:{name:string;note:string;price:number;sizes:string[];colors:string[]}};
 const [versions,setVersions]=useState<Version[]|null>(null);
 const [prior,setPrior]=useState<{result:ResearchResult;photos:Photo[]}[]>([]);
 async function history(){
  if(!productId)return;
  try{
   const sb=await requireAdmin();
   const q=await sb.from('ootd_research_history').select('id,changed_at,previous').eq('product_id',productId).order('id',{ascending:false}).limit(10);
   if(q.error)throw q.error;
   setVersions(q.data as Version[]);
  }catch{setError('Riwayat tidak dapat dimuat.');}
 }
 const lockHistory=busy||disabled;
 const measures=measurements(fields.note);
 const [automatic,setAutomatic]=useState(true);
 const allowed=photos.filter(p=>p.src&&!/\b(?:look\s*book|ai|generated|generatif)\b/i.test(p.alt??'')&&p.url===productId+'/'+p.id+'-1080.webp');
 const selection=selected.filter(v=>allowed.some(p=>p.url===v));
 const stamp=JSON.stringify({fields,selection,confirmed,automatic,productId});
 const [writing,setWriting]=useState(false);
 const [undo,setUndo]=useState<{id?:string;original:string;draft:string}|null>(null);
 const [feedback,setFeedback]=useState('');
 const editorStamp=JSON.stringify([productId,fields.name,fields.note]);
 const latest=useRef(editorStamp);
 latest.current=editorStamp;
 async function expandNote(){
  if(disabled||lock.current||!fields.note.trim())return;
  lock.current=true;setBusy(true);setWriting(true);busyChanged(true);setFeedback('');setError('');setMessage('');
  try{
   const result=await describeProduct(fields.name,fields.note);
   if(latest.current!==editorStamp){setFeedback('Teks berubah selama proses. Perubahan Anda dipertahankan.');return;}
   if(!result.expanded||result.source==='local'||!result.description.trim())throw Error('Belum ada hasil baru. Teks awal tetap utuh.');
   setUndo({id:productId,original:fields.note,draft:result.description});
   apply({note:result.description});
   setFeedback('Draf sudah diisi. Periksa detail produk sebelum menyimpan.');
  }catch(e){setFeedback(e instanceof Error&&e.name==='Error'?e.message:'Deskripsi belum dapat diperluas. Teks awal tetap utuh.');}
  finally{lock.current=false;setWriting(false);setBusy(false);busyChanged(false);}
 }
 const stale=!!proposal&&proposal.before!==stamp;
 const link=(()=>{try{const u=new URL(fields.link);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['shopee.co.id','s.shopee.co.id','shope.ee'].includes(u.hostname)?fields.link:'';}catch{return '';}})();
 async function start(batch=0){
  if(lock.current||disabled||!fields.name.trim()||(!link&&!selection.length)||selection.length&&!confirmed)return;
  setLocalOnly(false);lock.current=true;setBusy(true);busyChanged(true);setMessage('');setError('');if(!batch){setProposal(null);setPrior([]);setChosen([]);setExpanded(false);}
  const before=stamp,submitted=selection.map(path=>allowed.find(p=>p.url===path)!);
  try{const result=await researchProduct({name:fields.name,note:fields.note,link,productId,batch,assets:selection,confirmed,automatic:automatic&&!!productId&&!!link&&!selection.length});
   const sources=result.photo_paths?.map(path=>allowed.find(p=>p.url===path));
   if(batch&&proposal){setPrior(old=>[...old,proposal]);setChosen([]);}
   setProposal({result,before,photos:sources?.length?sources.map(p=>p??{id:'',url:'',src:'',alt:''}):submitted});}
  catch(e){setError(e instanceof Error?e.message:'Riset gagal. Data tidak berubah.');}
  finally{lock.current=false;setBusy(false);busyChanged(false);}
 }
 const collected=prior.map(p=>p.result);
 const evidence=proposal&&!proposal.result.sizes.length&&!collected.some(r=>r.sizes.length)&&!fields.sizes.trim()&&!stale?catalogSizes(fields.note):[];
 const current=proposal?.result;
 const allFacts=[...collected.flatMap(r=>r.facts),...(current?.facts??[])];
 const result=current?{...current,
  sizes:mergeVariants([], [...collected.flatMap(r=>r.sizes),...current.sizes,...evidence.map(e=>e.value)]),
  colors:mergeVariants([], [...collected.flatMap(r=>r.colors),...current.colors]),
  description:current.description??[...collected].reverse().find(r=>r.description)?.description??null
 }:undefined;
 const combined=(kind:'colors'|'sizes')=>mergeVariants(fields[kind].split(','),result?.[kind]??[]).join(', ');
 const offered=(kind:'colors'|'sizes')=>combined(kind).length<=500&&combined(kind)!==fields[kind]&&(result?.[kind].length||collected.some(r=>r[kind].length))?combined(kind):null;
 const options:{id:keyof Fields;label:string;value:string|number|null;shown:string}[]=result?[
  {id:'name',label:'Nama produk',value:result.title===fields.name?null:result.title,shown:result.title??''},
  {id:'note',label:'Deskripsi produk',value:result.description,shown:result.description??''},
  {id:'sizes',label:'Ukuran',value:offered('sizes'),shown:combined('sizes')},
  {id:'colors',label:'Warna',value:offered('colors'),shown:combined('colors')},
  {id:'price',label:'Harga',value:result.price,shown:result.price!==null?'Rp'+result.price.toLocaleString('id-ID'):''}
 ]:[];
 return <section className="studio-wide" aria-label="Riset produk">
 <div className="chips">
  <button type="button" className="btn" disabled={disabled||busy||!fields.note.trim()} onClick={()=>void expandNote()}>{writing?'Memperluas…':'Perluas deskripsi'}</button>
  {undo&&undo.id===productId&&undo.draft===fields.note&&<button type="button" className="btn alt" disabled={disabled||busy} onClick={()=>{apply({note:undo.original});setUndo(null);setFeedback('Deskripsi awal dikembalikan.');}}>Urungkan</button>}
 </div>
 <small role="status">{writing?'Menyusun deskripsi dari teks Anda…':feedback||'Gunakan catatan singkat atau spesifikasi di atas. Tautan dan foto tidak diperlukan.'}</small>
 {productId&&<details className="studio-advanced" onToggle={e=>{if(e.currentTarget.open&&versions===null)void history();}}><summary>Riwayat detail produk</summary>
 <small>Maksimal 10 versi sejak fitur aktif. Pemulihan hanya mengisi formulir. Periksa sebelum menyimpan.</small>
 {versions?.length===0&&<p>Belum ada perubahan tersimpan.</p>}
 {versions?.map(({id,changed_at,previous:v})=><details key={id}><summary>{new Date(changed_at).toLocaleString('id-ID')} · {v.name}</summary><p>{v.note}</p><p>Rp{v.price.toLocaleString('id-ID')} · {v.sizes.join(', ')} · {v.colors.join(', ')}</p>
 <button type="button" className="btn alt" disabled={lockHistory} onClick={()=>{apply({name:v.name,note:v.note??'',price:v.price,sizes:v.sizes.join(', '),colors:v.colors.join(', ')});setProposal(null);setMessage('Versi lama dimuat ke formulir.');}}>Muat versi ini</button></details>)}</details>}
 {measures.length>0&&<details className="studio-advanced"><summary>Detail ukuran dari deskripsi ({measures.length})</summary>{measures.map(m=><p key={m.quote}>{m.quote}</p>)}</details>}
 <div className="chips"><button type="button" className="btn alt" disabled={disabled||busy||!fields.name.trim()||(!link&&!selection.length)||!!selection.length&&!confirmed} onClick={()=>void start()}>{busy&&!writing?'Meriset…':'Riset Produk'}</button>
 {!fields.sizes.trim()&&localSizes.length>0&&<button type="button" className="btn alt" disabled={busy||disabled} onClick={reviewLocal}>Tinjau ukuran tanpa API</button>}</div>
 {productId&&link&&!selection.length&&<label><input type="checkbox" checked={automatic} disabled={busy||disabled} onChange={e=>setAutomatic(e.target.checked)}/> Jika detail belum lengkap, kirim hingga 3 foto berarsip asli ke Gemini untuk membaca spesifikasi. Foto berlabel Lookbook dilewati.</label>}
 {allowed.length>0&&<details className="studio-advanced"><summary>Riset dari foto asli penjual ({selection.length}/3)</summary><small>Pilih foto tabel ukuran atau spesifikasi dari penjual. Jangan pilih Lookbook hasil generasi. Foto terpilih dikirim ke Gemini untuk membaca tulisan.</small>
 <div className="chips" style={{maxHeight:240,overflowY:'auto',alignItems:'start'}}>{allowed.map((p,i)=><label key={p.id} style={{display:'inline-flex',flexDirection:'column',width:82,alignItems:'center',gap:4}}><img src={p.src} alt={'Foto '+(i+1)} width={72} height={72} loading="lazy" style={{objectFit:'contain'}}/><span><input type="checkbox" checked={selection.includes(p.url)} disabled={busy||disabled||selection.length>=3&&!selection.includes(p.url)} onChange={e=>{setSelected(old=>e.target.checked?[...old.filter(v=>allowed.some(p=>p.url===v)),p.url]:old.filter(v=>v!==p.url));setConfirmed(false);}}/> Foto {i+1}</span></label>)}</div>
 {selection.length>0&&<label><span><input type="checkbox" checked={confirmed} disabled={busy||disabled} onChange={e=>setConfirmed(e.target.checked)}/> Saya memastikan seluruh foto pilihan berasal dari penjual, bukan Lookbook.</span></label>}</details>}
 {!productId&&<small>Simpan produk dan unggah foto untuk mengaktifkan pembacaan spesifikasi foto.</small>}
 {busy&&!writing&&<p role="status">Mengidentifikasi halaman dan membaca sumber yang dipilih…</p>}{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 {result&&proposal&&<dialog ref={dialog} open className="research-dialog" onCancel={e=>{e.preventDefault();toggleReview();}} aria-label="Tinjauan data produk">
 <section className="market-review research-review" aria-label="Hasil riset produk">
 <div className="research-heading"><strong>{localOnly?'Ukuran katalog':'Hasil riset'}</strong>
 <button type="button" className="btn alt" onClick={toggleReview}>{expanded?'Ringkas':'Perbesar'}</button></div>
 {busy&&<p role="status">Memeriksa kelompok foto berikutnya…</p>}
 {!result.partial&&[result.link_status,result.photo_status].includes('retrieved')&&[result.link_status,result.photo_status].some(s=>s==='unavailable'||s==='unresolved')&&<small>Sebagian berhasil · bukti dari sumber yang terbaca tetap tersedia.</small>}
 <p role="status">Tautan: {statuses[result.link_status]} · Foto: {statuses[result.photo_status]}{result.cached?' · Hasil tersimpan':''}</p>
 {result.partial&&<p role="status">Sebagian sumber belum tersedia. Bukti yang berhasil dibaca disimpan. Coba lagi setelah 15 menit jika kuota tersedia.</p>}
 {prior.length>0&&<small>Status tautan dan foto di atas berlaku untuk kelompok {prior.length+1}. Ringkasan di bawah mencakup semua kelompok.</small>}
 {result.more_photos&&!stale&&!selection.length&&<button type="button" className="btn alt" disabled={busy||disabled||result.photo_status==='quota'||result.link_status==='quota'} onClick={()=>void start(prior.length+1)}>Periksa foto berikutnya</button>}
 {prior.length>0&&<small>Ukuran dan warna digabung dari {prior.length+1} kelompok. Draf deskripsi memakai usulan terakhir yang tersedia.</small>}
 {prior.map((p,i)=><details key={i}><summary>Bukti kelompok {i+1}</summary><ResearchEvidence facts={p.result.facts} photos={p.photos}/></details>)}
 {(['sizes','colors'] as const).map(k=>combined(k).length>500?<p role="alert" key={k}>{k==='sizes'?'Ukuran':'Warna'} melebihi 500 karakter. Daftar lama dipertahankan.</p>:null)}
 {result.link_status!=='retrieved'&&result.facts.some(f=>f.source==='url')&&<small>Identitas dari hasil terverifikasi hingga 7 hari terakhir. Halaman belum berhasil diverifikasi ulang.</small>}
 {result.photo_paths?.length? <small>Foto yang diperiksa · {proposal.photos.map((p,i)=>p.src?<a key={p.id} href={p.src} target="_blank" rel="noreferrer">Foto {i+1} ↗ </a>:null)}</small>:null}
 {!localOnly&&result.photo_status==='not_requested'&&automatic&&productId&&link&&!selection.length&&(!result.sizes.length||!result.colors.length||!result.facts.some(f=>f.kind==='material'))&&<small>Tidak ada foto yang dapat dipilih otomatis. Pilih foto asli penjual secara manual.</small>}
 {result.photo_status==='unavailable'&&<small>Belum ada teks foto yang bisa diverifikasi. Pilih foto tabel ukuran atau spesifikasi yang lebih jelas.</small>}
 {(result.photo_status==='quota'||result.link_status==='quota')&&<small>Riset dihentikan karena kuota. Data lama tetap tersimpan.</small>}
 <div className="chips">{[['Bahan',allFacts.some(f=>f.kind==='material')],['Ukuran',!!result.sizes.length],['Tabel ukuran',allFacts.some(f=>f.kind==='measurement')],['Warna',!!result.colors.length],['Deskripsi',!!result.description]].map(([label,ok])=><span key={String(label)}>{label} · {ok?'Ada':'Belum ditemukan'}</span>)}</div>
 {result.description&&fields.note.trim()&&!result.description.startsWith(fields.note.trim())&&<strong>Draf ringkas akan mengganti deskripsi lama jika dipilih. Periksa detail yang ingin dipertahankan.</strong>}
 {result.canonical_url&&<a href={result.canonical_url} target="_blank" rel="noreferrer">Buka halaman produk untuk mencocokkan ↗</a>}
 <small>Periksa bukti sebelum menerapkan. Kutipan Gemini/OCR mungkin salah baca; varian dan harga bukan jaminan stok. Data yang tidak ditemukan tidak akan diisi.</small>
 {evidence.length>0&&<details open><summary>Ukuran dari deskripsi katalog · periksa sebelum menerapkan</summary>{evidence.map(e=><p key={e.value}><strong>{e.value}</strong> · “{e.quote}”</p>)}</details>}
 <ResearchEvidence facts={result.facts} photos={proposal.photos}/>
 {!evidence.length&&!allFacts.length&&<p>Tidak ada fakta baru yang dapat dibuktikan. Data lama dipertahankan.</p>}
 {options.map(o=>o.value!==null?<label className="market-review-row" key={o.id}><input type="checkbox" checked={chosen.includes(o.id)} disabled={disabled||busy||stale} onChange={e=>setChosen(old=>e.target.checked?[...old,o.id]:old.filter(v=>v!==o.id))}/><span><strong>{o.label}</strong><small>Saat ini · {fields[o.id]||'Belum diisi'}</small><small style={{whiteSpace:'pre-line',overflowWrap:'anywhere'}}>Usulan · {o.shown}</small></span></label>:<small key={o.id}>{o.label}: tidak ada usulan baru.</small>)}
 {stale&&<p role="status">Data atau foto berubah. Jalankan riset ulang sebelum menerapkan.</p>}
 <div className="chips research-actions"><button type="button" className="btn" disabled={disabled||busy||stale||!chosen.length} onClick={()=>{const updates=Object.fromEntries(options.filter(o=>chosen.includes(o.id)&&o.value!==null).map(o=>[o.id,o.value])) as Partial<Fields>;apply(updates);setExpanded(false);setProposal(null);setMessage('Pilihan diterapkan ke form. Simpan produk untuk menyimpannya.');}}>Terapkan pilihan</button><button type="button" className="btn alt" onClick={()=>{setExpanded(false);setProposal(null);setPrior([]);}}>Abaikan</button></div></section></dialog>}
 </section>;
}
