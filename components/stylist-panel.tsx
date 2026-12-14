'use client';
import {useRef,useState,useMemo,lazy,Suspense} from 'react';
const OutfitPanel=lazy(()=>import('./outfit-panel'));
const PhotoMatchPanel=lazy(()=>import('./photo-match-panel'));
import type {Product} from '../lib/catalog-types';
import {productHref} from '../lib/site-paths';
import {ProductPicker} from './product-picker';
import {Photo,currency} from './product-photo';
import {emptyStylist,readStylist,storeStylist,stylistMatches,dailyEdit,occasions,styles,cheaperAlternatives,toggleComparison,comparisonItems,knownOccasions,type StylistPrefs} from '../lib/stylist';
import {parseFinderBudget} from '../lib/fashion-finder';

type Category={id:string;name:string};
const unknown='Belum tersedia';
const price=(p:Product)=>Number.isSafeInteger(p.price)&&p.price>0?currency(p.price):unknown;
export default function StylistPanel({products,categories,saved,initialId='',mode='stylist'}:{products:Product[];categories:Category[];saved:string[];initialId?:string;mode?:'stylist'|'compare'}){
 const [tab,setTab]=useState<'stylist'|'compare'|'outfit'|'photo'>(mode),[prefs,setPrefs]=useState<StylistPrefs>(readStylist),[submitted,setSubmitted]=useState<StylistPrefs|null>(null),[ids,setIds]=useState<string[]>(initialId?[initialId]:[]),[notice,setNotice]=useState('');
 const colors=useMemo(()=>[...new Set(products.filter(p=>p.status==='active').flatMap(p=>p.colors??[]))].sort((a,b)=>a.localeCompare(b,'id')), [products]);
 const update=(patch:Partial<StylistPrefs>)=>{setPrefs(p=>({...p,...patch}));setSubmitted(null);setNotice('');};
 const results=useMemo(()=>submitted?stylistMatches(products,submitted,saved):null,[products,submitted,saved]);
 const today=useMemo(()=>dailyEdit(products,prefs,saved,new Date()),[products,prefs,saved]);
 const comparisonTable=useRef<HTMLDivElement>(null);
 const compared=comparisonItems(ids,products),current=products.find(p=>p.id===initialId);
 const cheaper=current?cheaperAlternatives(current,products):[];
 const add=(id:string)=>{if(!id)return;if(!ids.includes(id)&&ids.length>=3){setNotice('Maksimal tiga produk. Hapus satu pilihan terlebih dahulu.');return;}setIds(old=>toggleComparison(old,id));setNotice('');};
 const resultList=(items:Product[],reason:string)=><ul className="stylist-results">{items.map(p=><li key={p.id}><Photo p={p} small/><div><a href={productHref(p.slug)}>{p.name}</a><strong>{price(p)}</strong><small>{reason}</small></div><button className="chip" type="button" aria-pressed={ids.includes(p.id)} aria-label={(ids.includes(p.id)?'Hapus dari perbandingan ':'Bandingkan ')+p.name} onClick={()=>add(p.id)}>{ids.includes(p.id)?'✓':'+'}</button></li>)}</ul>;
 return <div className="stylist-panel">
 <div className="stylist-tabs chips" role="group" aria-label="Eksplorasi gaya"><button className="chip" type="button" aria-pressed={tab==='stylist'} onClick={()=>setTab('stylist')}>Stylist</button><button className="chip" type="button" aria-pressed={tab==='compare'} onClick={()=>setTab('compare')}>Bandingkan ({ids.length}/3)</button><button className="chip" type="button" aria-pressed={tab==='outfit'} onClick={()=>setTab('outfit')}>Outfit</button><button className="chip" type="button" aria-pressed={tab==='photo'} onClick={()=>setTab('photo')}>Find My Match</button></div>
 {notice&&<p role="status">{notice}</p>}
 {tab==='photo'?<Suspense fallback={<p role="status">Memuat pencocokan…</p>}><PhotoMatchPanel products={products} categories={categories} saved={saved}/></Suspense>:tab==='outfit'?<Suspense fallback={<p role="status">Memuat outfit…</p>}><OutfitPanel products={products} categories={categories} saved={saved}/></Suspense>:tab==='stylist'?<>
 <p>Temukan pilihan sesuai kebutuhanmu. Gunakan data katalog yang tersedia.</p>
 <form className="stylist-form" onSubmit={e=>{e.preventDefault();if(parseFinderBudget(prefs.budget)===undefined){setNotice('Masukkan anggaran rupiah yang valid.');return;}setSubmitted({...prefs});setNotice('');}}>
 <label>Acara<select value={prefs.occasion} onChange={e=>update({occasion:e.target.value})}><option value="">Semua acara</option>{occasions.map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Gaya<select value={prefs.style} onChange={e=>update({style:e.target.value})}><option value="">Semua gaya</option>{styles.map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Segmen<select value={prefs.audience} onChange={e=>update({audience:e.target.value})}><option value="">Semua</option><option value="women">Wanita</option><option value="men">Pria</option><option value="kids">Anak</option><option value="unisex">Unisex</option></select></label>
 <label>Kategori<select value={prefs.category} onChange={e=>update({category:e.target.value})}><option value="">Semua kategori</option>{categories.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
 <label>Warna<select value={prefs.color} onChange={e=>update({color:e.target.value})}><option value="">Semua warna</option>{colors.map(c=><option key={c}>{c}</option>)}</select></label>
 <label>Anggaran maksimal (Rp)<input inputMode="numeric" maxLength={9} pattern="[0-9]*" value={prefs.budget} placeholder="150000" onChange={e=>update({budget:e.target.value})}/></label>
 <button type="submit" className="btn stylist-submit">Temukan pilihan</button></form>
 <div className="stylist-pref-actions"><button className="text-link" type="button" onClick={()=>setNotice(storeStylist(prefs)?'Preferensi disimpan di perangkat ini.':'Penyimpanan perangkat tidak tersedia.')}>Simpan preferensi</button><button className="text-link" type="button" onClick={()=>{setPrefs({...emptyStylist});setSubmitted(null);setNotice(storeStylist(null)?'Preferensi direset.':'Preferensi sesi direset.');}}>Reset preferensi</button></div>
 {results&&<section aria-label="Hasil Stylist"><h3>Pilihan untukmu</h3>{results.exact.length?resultList(results.exact,'Sesuai filter yang dipilih'):<p>Tidak ada produk yang memenuhi seluruh pilihan.</p>}{results.alternatives.length>0&&<><h3>Alternatif</h3><p>Acara atau gaya belum cocok; batas harga, warna, kategori dan segmen tetap berlaku.</p>{resultList(results.alternatives,'Alternatif acara / gaya')}</>}</section>}
 <section aria-label="Today's Edit"><h3>Today's Edit</h3><p>{today.title} · {today.day}</p>{today.items.length?resultList(today.items,'Pilihan dari katalog hari ini'):<p>Belum ada pilihan untuk preferensi ini.</p>}</section>
 </>:<>
 {compared.length < 2 ? <p role="status">{compared.length ? 'Pilih satu atau dua produk lagi.' : 'Pilih hingga tiga produk untuk dibandingkan.'}</p> :
   <button type="button" className="btn" onClick={()=>{
     comparisonTable.current?.focus({preventScroll:true});
     comparisonTable.current?.scrollIntoView({block:'nearest'});
   }}>Lihat perbandingan ({compared.length})</button>}
 {ids.length < 3 && <ProductPicker label="Bandingkan" onPick={add}
   products={products.filter(p => ['active','soldout'].includes(p.status) && !ids.includes(p.id))} />}
 {ids.length>compared.length&&<p role="status">{ids.length-compared.length} pilihan tidak tersedia. <button className="text-link" onClick={()=>setIds(compared.map(p=>p.id))}>Bersihkan</button></p>}
 {compared.length>0&&<div ref={comparisonTable} className="stylist-table-scroll" tabIndex={0} role="region" aria-label="Tabel perbandingan produk"><table><thead><tr><th scope="col">Detail</th>{compared.map(p=><th scope="col" key={p.id}><a href={productHref(p.slug)} aria-label={p.name}><span className="picker-image"><Photo p={p} small /></span>{p.name}</a><button type="button" className="text-link" aria-label={'Hapus '+p.name} onClick={()=>add(p.id)}>Hapus</button></th>)}</tr></thead><tbody>{[
 ['Harga', (p:Product)=>price(p)],['Selisih dari termurah',(p:Product)=>{const prices=compared.filter(x=>Number.isSafeInteger(x.price)&&x.price>0).map(x=>x.price);return prices.length>=2&&Number.isSafeInteger(p.price)&&p.price>0?currency(p.price-Math.min(...prices)):unknown;}],['Ukuran',(p:Product)=>p.sizes?.join(', ')||unknown],['Warna',(p:Product)=>p.colors?.join(', ')||unknown],['Acara',(p:Product)=>knownOccasions(p).join(', ')||unknown],['Status',(p:Product)=>p.status==='active'?'Aktif di katalog':'Stok habis']
 ].map(([label,render])=><tr key={label as string}><th scope="row">{label as string}</th>{compared.map(p=><td key={p.id}>{(render as (p:Product)=>string)(p)}</td>)}</tr>)}</tbody></table></div>}
 {current&&<section><h3>Alternatif lebih murah</h3>{cheaper.length?resultList(cheaper,'Jenis dan kategori sepadan; harga tercatat lebih rendah'):<p>Belum ada alternatif lebih murah yang sepadan.</p>}</section>}
 </>}
 </div>;
}
