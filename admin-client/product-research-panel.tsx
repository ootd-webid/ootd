import {useRef,useState} from 'react';
import {researchProduct,type ResearchFact,type ResearchResult} from './auto-category';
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
 const allowed=photos.filter(p=>p.src&&p.url===productId+'/'+p.id+'-1080.webp');
 const selection=selected.filter(v=>allowed.some(p=>p.url===v));
 const stamp=JSON.stringify({fields,selection,confirmed});
 const stale=!!proposal&&proposal.before!==stamp;
 const link=(()=>{try{const u=new URL(fields.link);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['shopee.co.id','s.shopee.co.id','shope.ee'].includes(u.hostname)?fields.link:'';}catch{return '';}})();
 async function start(){
  if(lock.current||disabled||!fields.name.trim()||(!link&&!selection.length)||selection.length&&!confirmed)return;
  lock.current=true;setBusy(true);busyChanged(true);setMessage('');setError('');setProposal(null);setChosen([]);
  const before=stamp,submitted=selection.map(path=>allowed.find(p=>p.url===path)!);
  try{const result=await researchProduct({name:fields.name,note:fields.note,link,productId,assets:selection,confirmed});setProposal({result,before,photos:submitted});}
  catch(e){setError(e instanceof Error?e.message:'Riset gagal. Data tidak berubah.');}
  finally{lock.current=false;setBusy(false);busyChanged(false);}
 }
 const result=proposal?.result;
 const options:{id:keyof Fields;label:string;value:string|number|null;shown:string}[]=result?[
  {id:'name',label:'Nama produk',value:result.title===fields.name?null:result.title,shown:result.title??''},
  {id:'note',label:'Deskripsi produk',value:result.description,shown:result.description??''},
  {id:'sizes',label:'Ukuran',value:result.sizes.length?result.sizes.join(', '):null,shown:result.sizes.join(', ')},
  {id:'colors',label:'Warna',value:result.colors.length?result.colors.join(', '):null,shown:result.colors.join(', ')},
  {id:'price',label:'Harga',value:result.price,shown:result.price!==null?'Rp'+result.price.toLocaleString('id-ID'):''}
 ]:[];
 return <section className="studio-wide" aria-label="Riset produk">
 <div className="chips"><button type="button" className="btn alt" disabled={disabled||busy||!fields.name.trim()||(!link&&!selection.length)||!!selection.length&&!confirmed} onClick={()=>void start()}>{busy?'Meriset…':'Riset Produk'}</button></div>
 {allowed.length>0&&<details className="studio-advanced"><summary>Riset dari foto asli penjual ({selection.length}/3)</summary><small>Pilih foto tabel ukuran atau spesifikasi dari penjual. Jangan pilih Lookbook hasil generasi. Foto terpilih dikirim ke Gemini untuk membaca tulisan.</small>
 <div className="chips" style={{maxHeight:240,overflowY:'auto',alignItems:'start'}}>{allowed.map((p,i)=><label key={p.id} style={{display:'inline-flex',flexDirection:'column',width:82,alignItems:'center',gap:4}}><img src={p.src} alt={'Foto '+(i+1)} width={72} height={72} loading="lazy" style={{objectFit:'contain'}}/><span><input type="checkbox" checked={selection.includes(p.url)} disabled={busy||disabled||selection.length>=3&&!selection.includes(p.url)} onChange={e=>{setSelected(old=>e.target.checked?[...old.filter(v=>allowed.some(p=>p.url===v)),p.url]:old.filter(v=>v!==p.url));setConfirmed(false);}}/> Foto {i+1}</span></label>)}</div>
 {selection.length>0&&<label><span><input type="checkbox" checked={confirmed} disabled={busy||disabled} onChange={e=>setConfirmed(e.target.checked)}/> Saya memastikan seluruh foto pilihan berasal dari penjual, bukan Lookbook.</span></label>}</details>}
 {!productId&&<small>Simpan produk dan unggah foto untuk mengaktifkan pembacaan spesifikasi foto.</small>}
 {busy&&<p role="status">Mengidentifikasi halaman dan membaca sumber yang dipilih…</p>}{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 {result&&proposal&&<section className="market-review" aria-label="Hasil riset produk">
 <p role="status">Tautan: {statuses[result.link_status]} · Foto: {statuses[result.photo_status]}{result.cached?' · Hasil tersimpan':''}</p>
 {result.canonical_url&&<a href={result.canonical_url} target="_blank" rel="noreferrer">Buka halaman produk untuk mencocokkan ↗</a>}
 <small>Periksa bukti sebelum menerapkan. Kutipan Gemini/OCR mungkin salah baca; varian dan harga bukan jaminan stok. Data yang tidak ditemukan tidak akan diisi.</small>
 <ResearchEvidence facts={result.facts} photos={proposal.photos}/>
 {!result.facts.length&&<p>Tidak ada fakta baru yang dapat dibuktikan. Data lama dipertahankan.</p>}
 {options.map(o=>o.value!==null?<label className="market-review-row" key={o.id}><input type="checkbox" checked={chosen.includes(o.id)} disabled={disabled||busy||stale} onChange={e=>setChosen(old=>e.target.checked?[...old,o.id]:old.filter(v=>v!==o.id))}/><span><strong>{o.label}</strong><small>{o.shown}</small></span></label>:<small key={o.id}>{o.label}: tidak ada usulan baru.</small>)}
 {stale&&<p role="status">Data atau foto berubah. Jalankan riset ulang sebelum menerapkan.</p>}
 <div className="chips"><button type="button" className="btn" disabled={disabled||busy||stale||!chosen.length} onClick={()=>{const updates=Object.fromEntries(options.filter(o=>chosen.includes(o.id)&&o.value!==null).map(o=>[o.id,o.value])) as Partial<Fields>;apply(updates);setProposal(null);setMessage('Pilihan diterapkan ke form. Simpan produk untuk menyimpannya.');}}>Terapkan pilihan</button><button type="button" className="btn alt" onClick={()=>setProposal(null)}>Abaikan</button></div></section>}
 </section>;
}
