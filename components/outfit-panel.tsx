'use client';
import {useMemo,useState,useRef,useEffect} from 'react';
import {readOwned,saveOwned,toggleOwned} from '../lib/wardrobe';
import type {Product} from '../lib/catalog-types';
import {productHref} from '../lib/site-paths';
import {ProductPicker} from './product-picker';
import {Photo,currency} from './product-photo';
import {CollectionPanel} from './shopping-discovery';
import {addCollection,readCollections,saveCollections} from '../lib/personal-collections';
import {readStylist,occasions,jakartaDay} from '../lib/stylist';
import {slots,slotLabels,checkOutfit,buildOutfit,outfitOptions,outfitShareText,type Outfit,type Slot,type Category} from '../lib/outfit-builder';
import {readSwipe,writeSwipe,swipeChoice,swipeDeck,emptySwipe} from '../lib/style-swipe';

export default function OutfitPanel({products,categories,saved}:{products:Product[];categories:Category[];saved:string[]}){
 const [tab,setTab]=useState<'mix'|'wardrobe'|'swipe'>('mix'),[initial]=useState(readStylist),[budget,setBudget]=useState(initial.budget),[audience,setAudience]=useState(initial.audience),[occasion,setOccasion]=useState(initial.occasion);
 const [outfit,setOutfit]=useState<Outfit>({}),[locked,setLocked]=useState<Slot[]>([]),[seed,setSeed]=useState(0),[message,setMessage]=useState(''),[name,setName]=useState(''),[changing,setChanging]=useState<Slot|null>(null);
 const [swipe,setSwipe]=useState(readSwipe);
 const [owned,setOwned]=useState<string[]>([]),[ownedReady,setOwnedReady]=useState(false),[ownedBusy,setOwnedBusy]=useState(false),[exporting,setExporting]=useState(false);
 useEffect(()=>{let active=true;void readOwned().then(ids=>{if(active){setOwned(ids);setOwnedReady(true);}});return()=>{active=false;};},[]);
 const changeOwned=async(id:string)=>{if(!id||ownedBusy||!ownedReady)return;const next=toggleOwned(owned,id);setOwnedBusy(true);setOwned(next);setMessage(await saveOwned(next)?'Kepemilikan diperbarui.':'Perubahan hanya berlaku pada sesi ini.');setOwnedBusy(false);};
 const gesture=useRef<{x:number;y:number;id:number}|null>(null);
 const check=useMemo(()=>checkOutfit(outfit,products,categories,budget,audience),[outfit,products,categories,budget,audience]);
 const liked=useMemo(()=>[...new Set([...saved,...swipe.liked])],[saved,swipe.liked]);
 const deck=useMemo(()=>swipeDeck(products,swipe),[products,swipe]);
 const card=deck[0];
 const generate=(daily=false)=>{const next=daily?Number(jakartaDay(new Date()).replace(/\D/g,'')):seed+1;const result=buildOutfit(products,categories,budget,outfit,locked,next,audience,occasion,liked);setOutfit(result.outfit);setMessage(result.error);setSeed(next);setChanging(null);};
 useEffect(()=>{generate(true);},[]);
 const vote=(like:boolean)=>{if(!card)return;const next=swipeChoice(swipe,card.id,like);setSwipe(next);setMessage(writeSwipe(next)?'':'Preferensi hanya berlaku selama sesi ini.');};
 const save=()=>{if(!check.complete||!outfit.core)return;try{const id=crypto.randomUUID(),rows=addCollection(readCollections(),name,id);if(!rows){setMessage('Nama koleksi tidak valid, sudah digunakan, atau batas koleksi tercapai.');return;}const next=rows.map(c=>c.id===id?{...c,productIds:check.rows.map(x=>x.p.id)}:c);if(saveCollections(next)){setMessage('Outfit disimpan ke koleksi pribadi.');setName('');}else setMessage('Penyimpanan perangkat tidak tersedia.');}catch{setMessage('Penyimpanan perangkat tidak tersedia.');}};
 const exportImage=async()=>{if(exporting||!check.complete||!outfit.core)return;setExporting(true);try{const {createOutfitCollage}=await import('../lib/outfit-collage');const {blob,missing}=await createOutfitCollage(check.rows.map(({slot,p})=>({p,label:slotLabels[slot]})),check.total);const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='ootd-outfit.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);setMessage(missing?'Kolase dibuat. '+missing+' foto tidak tersedia.':'Kolase outfit dibuat.');}catch{setMessage('Kolase belum dapat dibuat. Coba kembali atau gunakan bagikan outfit.');}finally{setExporting(false);}};
 const share=async()=>{if(!check.complete||!outfit.core)return;const text=outfitShareText(outfit,products,categories,budget);if(!text)return;try{if(navigator.share){await navigator.share({text});return;}if(navigator.clipboard){await navigator.clipboard.writeText(text);setMessage('Tautan outfit disalin.');return;}setMessage('Gunakan tautan WhatsApp untuk berbagi.');}catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setMessage('Gunakan tautan WhatsApp untuk berbagi.');}};
 return <div className="outfit-panel">
 <div className="chips outfit-tabs" role="group" aria-label="Ruang outfit">{([['mix','Mix & Match'],['wardrobe','Wardrobe'],['swipe','Style Swipe']] as const).map(([key,label])=><button type="button" className="chip" aria-pressed={tab===key} key={key} onClick={()=>{setTab(key);setMessage('');}}>{label}</button>)}</div>
 {message&&<p role="status">{message}</p>}
 {tab==='mix'?<>
 <form className="stylist-form" onSubmit={e=>{e.preventDefault();generate();}}>
 <details className="stylist-submit"><summary>Anggaran, segmen dan acara</summary><div className="stylist-form"><label>Anggaran set (Rp)<input aria-label="Anggaran set (Rp)" inputMode="numeric" maxLength={9} pattern="[0-9]*" value={budget} placeholder="250000" onChange={e=>{setBudget(e.target.value);setChanging(null);}}/></label>
 <label>Segmen outfit<select aria-label="Segmen outfit" value={audience} onChange={e=>{setAudience(e.target.value);setChanging(null);}}><option value="">Semua</option><option value="women">Wanita</option><option value="men">Pria</option><option value="kids">Anak</option><option value="unisex">Unisex</option></select></label>
 <label>Acara outfit<select aria-label="Acara outfit" value={occasion} onChange={e=>{setOccasion(e.target.value);setChanging(null);}}><option value="">Semua</option>{occasions.map(o=><option key={o}>{o}</option>)}</select></label>
 </div></details><button className="btn" type="submit">Acak ulang</button><button className="btn alt stylist-submit" type="button" onClick={()=>generate(true)}>Dress Me Today</button></form>
 <div className="outfit-overview">{check.rows.length>0&&<div className="outfit-lookbook" aria-label="Kolase outfit">{check.rows.map(({slot,p})=><a key={slot} href={productHref(p.slug)} aria-label={p.name}><Photo p={p} small/></a>)}</div>}
 <div className="outfit-editor"><p>Set dapat belum lengkap. Acara dan warna membantu urutan rekomendasi, bukan jaminan kecocokan.</p>
 <div className="outfit-slots">{slots.map(slot=>{const id=outfit[slot],p=products.find(x=>x.id===id),isLocked=locked.includes(slot);return <section key={slot} className="outfit-slot"><h3>{slotLabels[slot]}</h3><div className="outfit-slot-row">{p?<><a href={productHref(p.slug)} aria-label={'Lihat foto '+p.name}><Photo p={p} small/></a><div><a href={productHref(p.slug)}>{p.name}</a><strong>{p.price>0?currency(p.price):'Harga belum tersedia'}</strong></div></>:<p>{id?'Produk tidak tersedia':'Belum dipilih'}</p>}</div><div className="chips"><button type="button" className="chip" disabled={!id} aria-pressed={isLocked} aria-label={(isLocked?'Lepas kunci ':'Kunci ')+slotLabels[slot]} onClick={()=>{setLocked(old=>isLocked?old.filter(s=>s!==slot):[...old,slot]);setChanging(null);}}>{isLocked?'Terkunci':'Kunci'}</button><button className="chip" type="button" disabled={isLocked} aria-label={'Ganti '+slotLabels[slot]} onClick={()=>setChanging(changing===slot?null:slot)}>Ganti</button>{id&&!isLocked&&<button type="button" className="chip" aria-label={'Kosongkan '+slotLabels[slot]} onClick={()=>{setOutfit(o=>{const n={...o};delete n[slot];return n;});setChanging(null);}}>Hapus</button>}</div>
 {changing===slot && <ProductPicker label={'Pilih '+slotLabels[slot]}
   products={outfitOptions(slot,outfit,products,categories,budget,audience,occasion,liked)}
   onPick={id => {setOutfit(old => ({...old,[slot]:id}));setChanging(null);}} />}
 </section>;})}</div>
 <div className="outfit-total"><strong>Total estimasi: {currency(check.total)}</strong>{check.budget!==null&&check.budget!==undefined&&<span>{check.total<=check.budget?'Sisa '+currency(check.budget-check.total):'Melebihi '+currency(check.total-check.budget)}</span>}</div>
 {check.error&&<p role="alert">{check.error}</p>}
 <form className="collection-create" onSubmit={e=>{e.preventDefault();save();}}><input aria-label="Nama set" value={name} onChange={e=>setName(e.target.value)} placeholder="Nama set" maxLength={48} required/><button type="submit" className="btn alt" disabled={!check.complete||!outfit.core}>Simpan set</button></form>
 <div className="chips"><button type="button" className="btn alt" disabled={!check.complete||!outfit.core} onClick={()=>void share()}>Bagikan outfit</button><button type="button" className="btn alt" disabled={exporting||!check.complete||!outfit.core} onClick={()=>void exportImage()}>{exporting?'Membuat kolase…':'Simpan kolase'}</button>{check.complete&&outfit.core&&<a className="btn alt" href={'https://wa.me/?text='+encodeURIComponent(outfitShareText(outfit,products,categories,budget))}>WhatsApp</a>}</div></div></div>
 </>:tab==='wardrobe'?<><h3>Koleksi pribadi</h3><p>Kelola outfit dan produk pilihan di perangkat ini. Koleksi bukan catatan kepemilikan.</p><CollectionPanel products={products} saved={liked}/><section className="owned-panel" aria-label="Pakaian dimiliki"><h3>Sudah dimiliki</h3><p>Tandai sendiri produk yang sudah kamu miliki. Terpisah dari favorit dan koleksi.</p><ProductPicker label="Tandai dimiliki" products={products.filter(p=>!owned.includes(p.id))}
 disabled={!ownedReady||ownedBusy||owned.length>=300} onPick={changeOwned} />{owned.map(id=>{const p=products.find(x=>x.id===id);return <div className="owned-row" key={id}>{p?<a href={productHref(p.slug)}>{p.name}</a>:<span>Produk tidak tersedia</span>}<button className="text-link" type="button" disabled={ownedBusy} aria-label={'Hapus kepemilikan '+(p?.name??id)} onClick={()=>void changeOwned(id)}>Hapus</button></div>;})}</section></>:<>
 <h3>Style Swipe</h3><p>Geser kanan untuk suka, kiri untuk lewati. Tombol dapat digunakan tanpa gestur.</p>
 {card?<div className="swipe-card" onPointerDown={e=>{if(e.button!==0)return;gesture.current={x:e.clientX,y:e.clientY,id:e.pointerId};}} onPointerCancel={()=>{gesture.current=null;}} onPointerUp={e=>{const start=gesture.current;gesture.current=null;if(!start||start.id!==e.pointerId)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;if(Math.abs(dx)>=65&&Math.abs(dx)>Math.abs(dy)*1.4)vote(dx>0);}}>
 <Photo p={card} small/><a href={productHref(card.slug)}>{card.name}</a><strong>{currency(card.price)}</strong>
 </div>:<p>Semua pilihan sudah ditinjau.</p>}
 <div className="chips"><button type="button" className="btn alt" disabled={!card} onClick={()=>vote(false)}>Lewati</button><button type="button" className="btn" disabled={!card} onClick={()=>vote(true)}>Suka</button></div>
 <p>{swipe.liked.length} disukai · {swipe.skipped.length} dilewati</p><button type="button" className="text-link" onClick={()=>{setSwipe(emptySwipe());setMessage(writeSwipe(null)?'Preferensi swipe direset.':'Preferensi sesi direset.');}}>Reset swipe</button>
 </>}
 </div>;
}
