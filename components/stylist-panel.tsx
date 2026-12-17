'use client';
import {catalogSizes} from '../lib/catalog-sizes';
import {measurements} from '../lib/research-tools';
import {finderSize} from '../lib/fashion-finder';
import {useRef,useState,useMemo,lazy,Suspense} from 'react';
const OutfitPanel=lazy(()=>import('./outfit-panel'));
const PhotoMatchPanel=lazy(()=>import('./photo-match-panel'));
import type {Product} from '../lib/catalog-types';
import {productHref} from '../lib/site-paths';
import {Buy} from './product-details';
import {comparisonChoices,comparisonGap} from '../lib/stylist';
import {ProductPicker} from './product-picker';
import {Photo,currency} from './product-photo';
import {emptyStylist,readStylist,storeStylist,stylistMatches,dailyEdit,occasions,styles,cheaperAlternatives,toggleComparison,comparisonItems,knownOccasions,type StylistPrefs} from '../lib/stylist';
import {parseFinderBudget} from '../lib/fashion-finder';

type Category={id:string;name:string};
const unknown='Belum tersedia';
const price=(p:Product)=>Number.isSafeInteger(p.price)&&p.price>0?currency(p.price):unknown;
export default function StylistPanel({products,categories,saved,initialId='',mode='stylist'}:{products:Product[];categories:Category[];saved:string[];initialId?:string;mode?:'stylist'|'compare'|'photo'|'outfit'}){
 const [tab,setTab]=useState<'stylist'|'compare'|'outfit'|'photo'>(mode),[prefs,setPrefs]=useState<StylistPrefs>(readStylist),[submitted,setSubmitted]=useState<StylistPrefs|null>(null),[ids,setIds]=useState<string[]>(initialId?[initialId]:[]),[notice,setNotice]=useState('');
 const availableSizes=useMemo(()=>[...new Set(products.filter(p=>p.status==='active'&&(!prefs.category||p.category_id===prefs.category)).flatMap(p=>p.sizes??[]).map(finderSize).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id',{numeric:true})),[products,prefs.category]);
 const colors=useMemo(()=>[...new Set(products.filter(p=>p.status==='active').flatMap(p=>p.colors??[]))].sort((a,b)=>a.localeCompare(b,'id')), [products]);
 const update=(patch:Partial<StylistPrefs>)=>{setPrefs(p=>({...p,...patch}));setSubmitted(null);setNotice('');};
 const results=useMemo(()=>submitted?stylistMatches(products,submitted,saved):null,[products,submitted,saved]);
 const today=useMemo(()=>dailyEdit(products,prefs,saved,new Date()),[products,prefs,saved]);
 const [stage,setStage]=useState(0),[showResult,setShowResult]=useState(false),[filter,setFilter]=useState('Serupa'),[different,setDifferent]=useState(false);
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
 <div className="stylist-tabs chips" role="group" aria-label="Eksplorasi gaya"><button className="chip" type="button" aria-pressed={tab==='stylist'} onClick={()=>setTab('stylist')}>Stylist</button><button className="chip" type="button" aria-pressed={tab==='compare'} onClick={()=>{setTab('compare');setShowResult(ids.length>=2);top();}}>Bandingkan ({ids.length}/3)</button><button className="chip" type="button" aria-pressed={tab==='outfit'} onClick={()=>setTab('outfit')}>Outfit</button><button className="chip" type="button" aria-pressed={tab==='photo'} onClick={()=>setTab('photo')}>Find My Match</button></div>
 {notice&&<p role="status">{notice}</p>}
 {tab==='photo'?<Suspense fallback={<p role="status">Memuat pencocokan…</p>}><PhotoMatchPanel products={products} categories={categories} saved={saved}/></Suspense>:tab==='outfit'?<Suspense fallback={<p role="status">Memuat outfit…</p>}><OutfitPanel products={products} categories={categories} saved={saved}/></Suspense>:tab==='stylist'?<>
 <div className="stylist-overview"><div className="stylist-questionnaire"><form className="style-steps" onSubmit={e=>{e.preventDefault();if(stage<2){setStage(stage+1);return;}if(parseFinderBudget(prefs.budget)===undefined){setNotice('Masukkan anggaran rupiah yang valid.');return;}setSubmitted({...prefs});setStage(3);top();}}>
 {stage<3?<><div className="stylist-progress" role="progressbar" aria-label="Langkah Stylist" aria-valuemin={0} aria-valuemax={3} aria-valuenow={stage+1}>{[0,1,2].map(i=><span key={i} data-complete={i<=stage}/>)}</div><p>Langkah {stage+1} dari 3</p><h3>{['Mau dipakai ke mana?','Gaya favoritmu?','Berapa anggaranmu?'][stage]}</h3>
 <div className="choice-grid">{(stage===0?occasions:stage===1?styles:['100000','200000','300000']).map(v=>{const example=stage===0?products.find(p=>p.status==='active'&&p.product_images.length>0&&knownOccasions(p).some(o=>o===v)):undefined;return <button key={v} type="button" className={stage===0?'chip occasion-choice':'chip'} aria-pressed={[prefs.occasion,prefs.style,prefs.budget][stage]===v} onClick={()=>update(stage===0?{occasion:v}:stage===1?{style:v}:{budget:v})}>{example&&<span className="occasion-photo" aria-hidden="true"><Photo p={example} small/></span>}<span>{stage===2?'≤ '+currency(Number(v)):v}</span></button>})}</div>
 {stage===2&&<><div className="stylist-form"><label>Anggaran maksimal (Rp)<input inputMode="numeric" maxLength={9} pattern="[0-9]*" value={prefs.budget} placeholder="150000" onChange={e=>update({budget:e.target.value})}/></label>
 </div><details><summary>Filter tambahan</summary><div className="stylist-form"><label>Segmen<select value={prefs.audience} onChange={e=>update({audience:e.target.value})}><option value="">Semua</option><option value="women">Wanita</option><option value="men">Pria</option><option value="kids">Anak</option><option value="unisex">Unisex</option></select></label>
 <label>Kategori<select value={prefs.category} onChange={e=>update({category:e.target.value,size:""})}><option value="">Semua kategori</option>{categories.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
 <label>Ukuran<select value={prefs.size??''} onChange={e=>update({size:e.target.value})}><option value="">Semua ukuran</option>{availableSizes.map(size=><option key={size}>{size}</option>)}</select></label>
 <label>Warna<select value={prefs.color} onChange={e=>update({color:e.target.value})}><option value="">Semua warna</option>{colors.map(c=><option key={c}>{c}</option>)}</select></label>
 </div></details></>}
 <div className="step-nav">{stage>0&&<button type="button" className="chip" onClick={()=>setStage(stage-1)}>Kembali</button>}
 <button type="button" className="chip" onClick={()=>{update(stage===0?{occasion:''}:stage===1?{style:''}:{budget:''});if(stage<2)setStage(stage+1);else{setSubmitted({...prefs,budget:''});setStage(3);top();}}}>Lewati</button>
 <button type="submit" className="btn">{stage===2?'Temukan pilihan':'Lanjut'}</button></div></>:<button type="button" className="chip" onClick={()=>{setStage(0);setSubmitted(null);}}>Ubah pilihan</button>}
 </form>
 <div className="stylist-pref-actions"><button className="text-link" type="button" onClick={()=>setNotice(storeStylist(prefs)?'Preferensi disimpan di perangkat ini.':'Penyimpanan perangkat tidak tersedia.')}>Simpan preferensi</button><button className="text-link" type="button" onClick={()=>{setStage(0);setPrefs({...emptyStylist});setSubmitted(null);setNotice(storeStylist(null)?'Preferensi direset.':'Preferensi sesi direset.');}}>Reset preferensi</button></div></div>
 <section className="daily-curation" aria-label="Today's Edit"><h3>Today's Edit</h3><p>{today.title} · {today.day}</p>{today.items.length?resultList(today.items,'Pilihan dari katalog hari ini'):<p>Belum ada pilihan untuk preferensi ini.</p>}</section></div>
 {results&&<section aria-label="Hasil Stylist"><h3>Pilihan untukmu</h3>{results.exact.length?resultList(results.exact,'Sesuai filter yang dipilih'):<p>Tidak ada produk yang memenuhi seluruh pilihan.</p>}{results.alternatives.length>0&&<><h3>Alternatif</h3><p>Acara atau gaya belum cocok; batas harga, warna, kategori dan segmen tetap berlaku.</p>{resultList(results.alternatives,'Alternatif acara / gaya')}</>}</section>}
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
