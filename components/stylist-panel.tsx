'use client';
import {catalogSizes} from '../lib/catalog-sizes';
import {measurements} from '../lib/research-tools';
import {useRef,useState,useMemo} from 'react';
import type {Product} from '../lib/catalog-types';
import {productHref} from '../lib/site-paths';
import {Buy} from './product-details';
import {comparisonChoices,comparisonGap} from '../lib/stylist';
import {ProductPicker} from './product-picker';
import {Photo,currency} from './product-photo';
import {emptyStylist,stylistMatches,occasions,cheaperAlternatives,toggleComparison,comparisonItems,knownOccasions,type StylistPrefs} from '../lib/stylist';
import {parseFinderBudget} from '../lib/fashion-finder';

type Category={id:string;name:string};
const unknown='Belum tersedia';
const price=(p:Product)=>Number.isSafeInteger(p.price)&&p.price>0?currency(p.price):unknown;
export default function StylistPanel({products,categories,saved,initialId='',mode='stylist'}:{products:Product[];categories:Category[];saved:string[];initialId?:string;mode?:'stylist'|'compare'}){
 const [tab,setTab]=useState<'stylist'|'compare'>(mode),[prefs,setPrefs]=useState<StylistPrefs>({...emptyStylist}),[submitted,setSubmitted]=useState<StylistPrefs|null>(null),[ids,setIds]=useState<string[]>(initialId?[initialId]:[]),[notice,setNotice]=useState('');
 const update=(patch:Partial<StylistPrefs>)=>{setPrefs(p=>({...p,...patch}));setSubmitted(null);setNotice('');};
 const results=useMemo(()=>submitted?stylistMatches(products,submitted,saved):null,[products,submitted,saved]);
 const [showResult,setShowResult]=useState(false),[filter,setFilter]=useState('Serupa'),[different,setDifferent]=useState(false);
 const panel=useRef<HTMLDivElement>(null);
 const top=()=>requestAnimationFrame(()=>{const dialog=panel.current?.closest('dialog');if(dialog)dialog.scrollTop=0;panel.current?.focus({preventScroll:true});});
 const compared=comparisonItems(ids,products),current=products.find(p=>p.id===initialId);
 const viewing=showResult&&compared.length>=2;
 const gap=comparisonGap(compared);
 const features=compared.map(p=>[
  ['Kategori',categories.filter(c=>c.id===p.category_id).map(c=>c.name)],['Ukuran',p.sizes?.length?p.sizes:catalogSizes(p.note??'').map(s=>s.value)],['Detail ukuran',measurements(p.note??'').map(r=>r.quote)],['Warna',p.colors??[]],['Acara',knownOccasions(p)],['Stok',p.status==='soldout'?['Habis']:['Tersedia']]
 ] as [string,string[]][]);
 const cheaper=current?cheaperAlternatives(current,products):[];
 const add=(id:string)=>{if(!id)return;if(!ids.includes(id)&&ids.length>=3){setNotice('Maksimal tiga produk. Hapus satu pilihan terlebih dahulu.');return;}setIds(old=>toggleComparison(old,id));setNotice('');};
 const resultList=(items:Product[],reason:string)=><ul className="stylist-results">{items.map(p=><li key={p.id}><Photo p={p} small/><div><a href={productHref(p.slug)}>{p.name}</a><strong>{price(p)}</strong><small>{reason}</small></div><button className="chip" type="button" aria-pressed={ids.includes(p.id)} aria-label={(ids.includes(p.id)?'Hapus dari perbandingan ':'Bandingkan ')+p.name} onClick={()=>add(p.id)}>{ids.includes(p.id)?'✓':'+'}</button></li>)}</ul>;
 return <div className="stylist-panel" ref={panel} tabIndex={-1}>
 <div className="stylist-tabs chips" role="group" aria-label="Eksplorasi gaya"><button className="chip" type="button" aria-pressed={tab==='stylist'} onClick={()=>setTab('stylist')}>Stylist</button><button className="chip" type="button" aria-pressed={tab==='compare'} onClick={()=>{setTab('compare');setShowResult(ids.length>=2);top();}}>Bandingkan ({ids.length}/3)</button></div>
 {notice&&<p role="status">{notice}</p>}
 {tab==='stylist'?<>
 <form className="stylist-simple" onSubmit={e=>{e.preventDefault();if(parseFinderBudget(prefs.budget)===undefined){setNotice('Masukkan anggaran rupiah yang valid.');return;}setSubmitted({...prefs});setNotice('');top();}}>
 <h3>Mau dipakai ke mana?</h3>
 <div className="choice-grid">{occasions.map(v=><button key={v} type="button" className="chip" aria-pressed={prefs.occasion===v} onClick={()=>{const next={...prefs,occasion:prefs.occasion===v?'':v};setPrefs(next);setSubmitted(next);setNotice('');}}>{v}</button>)}</div>
 <div className="stylist-form"><label>Segmen<select value={prefs.audience} onChange={e=>{const next={...prefs,audience:e.target.value};setPrefs(next);if(submitted)setSubmitted(next);}}><option value="">Semua</option><option value="women">Wanita</option><option value="men">Pria</option><option value="kids">Anak</option><option value="unisex">Unisex</option></select></label><label>Anggaran maksimal (opsional)<input inputMode="numeric" maxLength={9} pattern="[0-9]*" value={prefs.budget} placeholder="Rp" onChange={e=>update({budget:e.target.value})}/></label></div>
 <div className="step-nav"><button type="button" className="chip" onClick={()=>{setPrefs({...emptyStylist});setSubmitted(null);setNotice('');}}>Reset</button><button type="submit" className="btn">Lihat rekomendasi</button></div>
 </form>
 {results&&<section aria-label="Hasil Stylist"><h3>Pilihan untukmu</h3>{results.exact.length?resultList(results.exact,'Relevan dengan kebutuhanmu'):<p>Tidak ada produk yang memenuhi seluruh pilihan.</p>}{results.alternatives.length>0&&<><h3>Alternatif</h3><p>Pilihan lain sesuai batas anggaran dan segmen.</p>{resultList(results.alternatives,'Alternatif acara / gaya')}</>}</section>}
 </>:<>
 {ids.length>compared.length&&<button className="chip" onClick={()=>setIds(compared.map(p=>p.id))}>Bersihkan pilihan tidak tersedia</button>}
 {!viewing?<section className="compare-select">
 <h3>{compared.length?'Pilih pembanding':'Pilih produk pertama'}</h3><p>Pilih hingga tiga produk untuk melihat perbedaannya.</p>

 {ids.length<3&&<><div className="choice-grid">{['Serupa','Termurah','Tersimpan','Semua'].filter(x=>x!=='Serupa'||compared.length).map(x=><button className="chip" key={x} aria-pressed={filter===x||(!compared.length&&filter==='Serupa'&&x==='Semua')} onClick={()=>setFilter(x)}>{x}</button>)}</div>
 <ProductPicker label="Bandingkan" alwaysSearch selected={ids} products={[...compared,...comparisonChoices(products,compared,filter,saved)]} onPick={id=>{add(id);}}/></>}
 <div className="compare-tray">{compared.map(p=><button type="button" className="chosen-photo" key={p.id} aria-label={'Hapus '+p.name} onClick={()=>add(p.id)}><Photo p={p} small/><span>×</span></button>)}
 {compared.length>=2?<button className="btn" type="button" onClick={()=>{setShowResult(true);top();}}>Lihat perbandingan ({compared.length})</button>:<p role="status">{compared.length?'Pilih satu atau dua produk lagi.':'Pilih hingga tiga produk untuk dibandingkan.'}</p>}</div>
 </section>:<section className="compare-results" aria-label="Hasil perbandingan produk"><h3>Bandingkan</h3>
 <div className="step-nav"><button className="chip" onClick={()=>{setShowResult(false);top();}}>Ubah pilihan</button>
 <button className="chip" aria-pressed={different} onClick={()=>setDifferent(!different)}>Hanya perbedaan</button></div>
 {gap!==null&&<h3>{gap?'Selisih harga '+currency(gap):'Harga sama'}</h3>}
 {compared.length===3&&<p>Geser untuk melihat ketiga produk →</p>}
 <div className="compare-layout"><div className="compare-deck">{compared.map((p,i)=><article key={p.id}>
 <a href={productHref(p.slug)} aria-label={p.name}><span className="picker-image"><Photo p={p} small/></span><span className="picker-name">{p.name}</span></a>
 <strong>{price(p)}</strong>
 {i===0?<small>Pilihan awal</small>:Number.isSafeInteger(compared[0].price)&&compared[0].price>0&&Number.isSafeInteger(p.price)&&p.price>0?<small>{p.price<compared[0].price?'Lebih hemat '+currency(compared[0].price-p.price):p.price>compared[0].price?'Lebih mahal '+currency(p.price-compared[0].price):'Harga sama'}</small>:<small>Harga belum dapat dibandingkan</small>}
 {features[i].map(([label,values],j)=>{
 const normalized=(items:string[])=>[...new Set(items.map(v=>v.trim().toLocaleLowerCase('id')))].sort().join('|');
 const same=features.every(row=>normalized(row[j][1])===normalized(values));
 if(same&&(different||(label==='Stok'&&values[0]==='Tersedia')||!values.length))return null;
 return <div className="compare-value" key={label}><b>{label}</b>{values.length>2?<details><summary>{values.length} pilihan</summary>{values.join(', ')}</details>:values.join(', ')||unknown}</div>;
 })}
 <a className="btn alt" href={productHref(p.slug)}>Lihat produk</a><Buy p={p}/><button className="chip" aria-label={'Hapus '+p.name} onClick={()=>{add(p.id);if(compared.length===2)setShowResult(false);top();}}>Hapus</button></article>)}</div><aside className="compare-summary"><h3>Mana yang cocok?</h3>{gap!==null&&<p>{gap===0?'Harga produk sama.':'Selisih harga tertinggi dan terendah '+currency(gap)+'.'}</p>}{compared.map(p=><div key={p.id}><strong>{p.name}</strong>{p.sizes.length>0&&<p>Ukuran tersedia: {p.sizes.join(', ')}</p>}{knownOccasions(p).length>0&&<p>Acara tercatat: {knownOccasions(p).join(', ')}</p>}</div>)}</aside></div></section>}
 {current&&ids.length<3&&<section><h3>Alternatif lebih murah</h3>{cheaper.length?resultList(cheaper,'Jenis dan kategori sepadan; harga tercatat lebih rendah'):<p>Belum ada alternatif lebih murah yang sepadan.</p>}</section>}
 </>}
 </div>;
}
