'use client';
import {productVideos} from '../lib/media-library';
import {productHref} from '../lib/site-paths';
import {Photo,Bookmark,currency} from './product-photo';
import {DeferredContent} from './deferred-content';
export {currency} from './product-photo';
import {catalogImageSizes} from '../lib/catalog-image-sizes';
import {parseLocalCatalogQuery,matchLocalCatalog} from '../lib/contextual-catalog-search';
import {shareProduct} from '../lib/attribution';
import {lazy,Suspense,useState,useEffect,useLayoutEffect,useRef,useMemo,useCallback,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import type {Product,Look} from '../lib/catalog-types';
import {cardTitle, shelfTitle} from '../lib/storefront-labels';
import {audienceLabels,matchesAudience,isAudience} from '../supabase/functions/ootd-caption/audience';
import {catalogQueryLimit,relatedProducts,readCatalogFilters,readTabletColumns,nextTabletColumns,tabletColumnsKey,type TabletColumns} from '../lib/catalog-ui';
import {readDiscovery,discoveryEvent,setDiscoveryEnabled,clearDiscovery,discoveryRank,recentProducts} from '../lib/local-discovery';
const loadProductVideo=()=>import('./product-video');
const ProductVideo=lazy(loadProductVideo);
let loadedDetails:typeof import('./product-details').default|undefined;
export async function preloadProductDetails(){
  const module=await import('./product-details');
  loadedDetails=module.default;
  return module;
}
const Details=lazy(preloadProductDetails);
const CuratedLooks=lazy(()=>import('./shopping-discovery').then(m=>({default:m.CuratedLooks})));
const FashionFinder=lazy(()=>import('./shopping-discovery').then(m=>({default:m.FashionFinder})));
const CollectionPanel=lazy(()=>import('./shopping-discovery').then(m=>({default:m.CollectionPanel})));
const loadCuratedLooks=(products:Product[])=>import('../static/catalog').then(m=>m.loadLooks(products,true));
function savedIds():string[]{
  try {const value=JSON.parse(localStorage.getItem('ootd-saved')??'[]');return Array.isArray(value)?value.filter(v=>typeof v==='string'):[];}catch{return [];}
}
function useFavorites(){
  const [ids,setIds]=useState(savedIds);
  useEffect(()=>{const read=()=>setIds(savedIds());read();window.addEventListener('storage',read);window.addEventListener('ootd-favorites',read);return()=>{window.removeEventListener('storage',read);window.removeEventListener('ootd-favorites',read);};},[]);
  function toggle(id:string){const current=ids;const next=current.includes(id)?current.filter(item=>item!==id):[...current,id];setIds(next);try{localStorage.setItem('ootd-saved',JSON.stringify(next));window.dispatchEvent(new Event('ootd-favorites'));}catch{}}
  return {ids,toggle};
}
export function SavedNav(){
  const {ids}=useFavorites();
  const [active,setActive]=useState(false);
  useEffect(()=>{
    const sync=()=>{const url=new URL(location.href);const home=Boolean(document.querySelector('[data-catalog-home]'))||(url.pathname==='/'&&!['produk','outfit','halaman'].some(key=>url.searchParams.has(key)));setActive(home&&url.searchParams.get('kategori')==='tersimpan');};
    sync();window.addEventListener('popstate',sync);window.addEventListener('ootd-catalog-filters',sync);
    return()=>{window.removeEventListener('popstate',sync);window.removeEventListener('ootd-catalog-filters',sync);};
  },[]);
  function openSaved(){
    const catalog=document.querySelector('[data-catalog-home]');
    if(!catalog){location.assign('/?kategori=tersimpan#etalase');return;}
    const url=new URL(location.href);
    if(url.searchParams.get('kategori')==='tersimpan')url.searchParams.delete('kategori');
    else{url.searchParams.set('kategori','tersimpan');url.searchParams.delete('q');url.searchParams.delete('cepat');url.searchParams.delete('segmen');}
    url.hash='etalase';
    history.pushState(null,'',url);
    window.dispatchEvent(new PopStateEvent('popstate'));
    catalog.scrollIntoView({block:'start'});
  }
  return <button type="button" className="chip nav-icon nav-saved" aria-label={'Tersimpan ('+ids.length+')'} aria-pressed={active} title="Produk tersimpan" onClick={openSaved}>
    <Bookmark active={active}/>
    {ids.length>0&&<span className="nav-saved-count" aria-hidden="true">{ids.length>99?'99+':ids.length}</span>}
  </button>;
}
function CardPhoto({p,open,priority=false,eager=false,columns=2}:{p:Product;open:()=>void;priority?:boolean;eager?:boolean;columns?:TabletColumns}){
  const [second,setSecond]=useState(false);const start=useRef<number|null>(null);const swiped=useRef(false);
  return <a className="card-photo-link" href={productHref(p.slug)} onPointerEnter={e=>{if(e.pointerType==='mouse'&&p.product_images.length>1)setSecond(true);}} onPointerLeave={e=>{if(e.pointerType==='mouse')setSecond(false);}} onTouchStart={e=>{start.current=e.touches[0].clientX;swiped.current=false;}} onTouchEnd={e=>{if(start.current===null)return;const delta=e.changedTouches[0].clientX-start.current;start.current=null;if(Math.abs(delta)>40&&p.product_images.length>1){swiped.current=true;setSecond(delta<0);}}} onTouchCancel={()=>{start.current=null;swiped.current=false;}} onClick={e=>{if(swiped.current){swiped.current=false;e.preventDefault();return;}if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();open();}}}><Photo p={p} index={second?1:0} sizes={catalogImageSizes(columns)} lazy={!eager} priority={priority}/></a>;
}
export function ProductDetails({p,related=[]}:{p:Product;related?:Product[]}){const f=useFavorites();const FullDetails=loadedDetails??Details;return <DeferredContent><Suspense fallback={<p role="status">Memuat detail produk…</p>}><FullDetails full p={p} related={related} saved={f.ids.includes(p.id)} toggle={()=>f.toggle(p.id)}/></Suspense></DeferredContent>;}
function GridDensityIcon({columns}:{columns:TabletColumns}){
 const size=20/columns,gap=2,cell=size-gap;
 return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.35" aria-hidden="true">{Array.from({length:columns*2},(_,i)=><rect key={i} x={3+(i%columns)*size} y={2+(Math.floor(i/columns))*10} width={cell} height={8} rx=".8"/>)}</svg>;
}
const initialCatalogLimit=12,catalogBatchSize=24;
function CatalogMore({hasMore,partial,failed,onMore}:{hasMore:boolean;partial:boolean;failed:boolean;onMore:()=>void}){
 const marker=useRef<HTMLDivElement>(null);
 const [pending,setPending]=useState(false);
 const automatic=typeof IntersectionObserver!=='undefined';
 useEffect(()=>{
  if(!hasMore||!automatic||!marker.current)return;
  const node=marker.current;let timer:number|undefined,started=false;
  const observer=new IntersectionObserver(entries=>{
   if(started||!entries.some(entry=>entry.isIntersecting))return;
   started=true;observer.disconnect();setPending(true);
   // Cached products are appended in a single bounded batch, with a short visual transition.
   const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
   timer=window.setTimeout(onMore,reduce?0:240);
  },{threshold:0});
  observer.observe(node);
  return()=>{observer.disconnect();if(timer!==undefined)window.clearTimeout(timer);};
 },[hasMore,automatic,onMore]);
 if(!hasMore&&!partial&&!failed)return null;
 if(!hasMore&&!partial&&failed)return <div className="catalog-load-more"><button type="button" className="btn alt" onClick={()=>location.reload()}>Coba lagi</button></div>;
 if(hasMore&&!automatic)return <div className="catalog-load-more"><button type="button" className="btn alt" onClick={onMore}>Muat lagi</button></div>;
 const loading=pending||(!hasMore&&partial);
 return <div ref={marker} className="catalog-load-more" data-catalog-sentinel={hasMore?'true':undefined}>
  {loading&&<span className="catalog-loading-dots" role="status"><span className="visually-hidden">Memuat produk lainnya…</span><span aria-hidden="true"/><span aria-hidden="true"/><span aria-hidden="true"/></span>}
 </div>;
}
export function Catalog({products,categories,failed,looks=[],home=false,partial=false,heroTitle='Temukan Gaya Terbaikmu',heroDescription='Kurasi fashion wanita, pria, dan aksesori pilihan untuk setiap gaya dan kesempatan.'}:{heroTitle?:string;heroDescription?:string;partial?:boolean;home?:boolean;products:Product[];categories:{id:string;name:string;slug:string}[];failed:boolean;looks?:Look[]}){
  const f=useFavorites();
  const [discovery,setDiscovery]=useState(readDiscovery);
  const [looksOpen,setLooksOpen]=useState(false),[finderMode,setFinderMode]=useState(false),[collectionsOpen,setCollectionsOpen]=useState(false);
  const looksDialog=useRef<HTMLDialogElement>(null),looksTrigger=useRef<HTMLButtonElement|null>(null);
  useEffect(()=>{if(looksOpen&&!looksDialog.current?.open)looksDialog.current?.showModal();},[looksOpen]);
  useEffect(()=>{const close=()=>looksDialog.current?.close();window.addEventListener('popstate',close);return()=>window.removeEventListener('popstate',close);},[]);
  useEffect(()=>{const sync=()=>setDiscovery(readDiscovery());sync();window.addEventListener(discoveryEvent,sync);window.addEventListener('storage',sync);return()=>{window.removeEventListener(discoveryEvent,sync);window.removeEventListener('storage',sync);};},[]);
  const [toolbarHost,setToolbarHost]=useState<HTMLElement|null>();
  useLayoutEffect(()=>{setToolbarHost(home?document.getElementById('catalog-header-tools'):null);},[home]);
  const [filters,setFilters]=useState(()=>readCatalogFilters(new URLSearchParams(typeof location==='undefined'?'':location.search),categories.map(c=>c.slug)));
  const [query,setQuery]=useState(filters.q);const [limit,setLimit]=useState(initialCatalogLimit);
  const loadNext=useCallback(()=>setLimit(current=>current+catalogBatchSize),[]);
  const [ranked,setRanked]=useState<{ids:string[]}|null>(null);
  useEffect(()=>{
    const update=(event:Event)=>{setRanked((event as CustomEvent).detail);setLimit(initialCatalogLimit);};
    const clear=()=>setRanked(null);
    window.addEventListener('ootd-ranked-search',update);
    window.addEventListener('popstate',clear);
    return()=>{window.removeEventListener('ootd-ranked-search',update);window.removeEventListener('popstate',clear);};
  },[]);
  const [tabletColumns,setTabletColumns]=useState<TabletColumns>(()=>{try{return readTabletColumns(localStorage.getItem(tabletColumnsKey));}catch{return 2;}});
  function cycleGrid(){const next=nextTabletColumns(tabletColumns);setTabletColumns(next);try{localStorage.setItem(tabletColumnsKey,String(next));}catch{}}

  useEffect(()=>{const sync=(event:Event)=>{const value=(event as CustomEvent).detail;if(typeof value==='string')setQuery(value.slice(0,catalogQueryLimit));};window.addEventListener('ootd-header-search',sync);return()=>window.removeEventListener('ootd-header-search',sync);},[]);
  const [selected,select]=useState<Product|null>(null);const dialog=useRef<HTMLDialogElement>(null);const detailTrigger=useRef<HTMLElement|null>(null),detailBackdrop=useRef(false);
  function openDetail(p:Product){detailTrigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;void preloadProductDetails().catch(()=>{});select(p);}
  useEffect(()=>{const close=()=>dialog.current?.open&&dialog.current.close();window.addEventListener('popstate',close);return()=>window.removeEventListener('popstate',close);},[]);
  const categoryKey=JSON.stringify(categories.map(c=>c.slug));
  useEffect(()=>{const sync=()=>{const u=new URL(location.href).searchParams;const state=readCatalogFilters(u,JSON.parse(categoryKey) as string[]);setFilters(state);setQuery(state.q);setLimit(initialCatalogLimit);};sync();window.addEventListener('popstate',sync);return()=>window.removeEventListener('popstate',sync);},[categoryKey]);
  function apply(patch:Partial<typeof filters>,replace=false){const next={...filters,...patch};setFilters(next);setLimit(initialCatalogLimit);const url=new URL(location.href);for(const [k,v] of Object.entries(next)){if(v&&!(k==='urut'&&v==='baru'))url.searchParams.set(k,v);else url.searchParams.delete(k);}if(replace)history.replaceState(null,'',url);else history.pushState(null,'',url);window.dispatchEvent(new Event('ootd-catalog-filters'));}
  useEffect(()=>{if(query===filters.q)return;const timer=setTimeout(()=>apply({q:query},true),250);return()=>clearTimeout(timer);},[query,filters]);
  useEffect(()=>{if(selected&&!dialog.current?.open)dialog.current?.showModal();},[selected]);
  useEffect(()=>{if(!selected||partial)return;const current=products.find(p=>p.id===selected.id);if(!current){dialog.current?.close();select(null);}else if(current!==selected)select(current);},[products,selected,partial]);
  const names=useMemo(()=>new Map(categories.map(c=>[c.id,c])),[categories]);
  const favorites=useMemo(()=>new Set(f.ids),[f.ids]);
  const matches=useMemo(()=>{
    const order=ranked&&new Map(ranked.ids.map((id,index)=>[id,index]));
    const query=filters.q.toLocaleLowerCase('id').trim();
    const contextual=parseLocalCatalogQuery(query);
    const candidates=products.filter(p=>{
    const cat=names.get(p.category_id);
    return matchesAudience(p.audience,filters.segmen)&&(!filters.kategori||(filters.kategori==='tersimpan'?favorites.has(p.id):filters.kategori===cat?.slug))&&
      (!ranked||order?.has(p.id))&&
      (ranked?matchLocalCatalog(p,cat?.name??'',{...contextual,terms:[]}):!query||matchLocalCatalog(p,cat?.name??'',contextual))&&
      (filters.cepat!=='hemat'||p.price<150000)&&(filters.cepat!=='hemat100'||p.price<100000)&&(filters.cepat!=='hemat300'||p.price<300000)&&(filters.cepat!=='minggu'||Date.now()-Date.parse(p.created_at)<7*86400000);
  });
    if(filters.cepat==='dilihat')return recentProducts(candidates,discovery);
    if(filters.urut==='untukmu'&&!ranked&&!query&&filters.kategori!=='tersimpan')return discoveryRank(candidates,products,discovery,f.ids);
    return candidates.sort((a,b)=>filters.urut==='rendah'?a.price-b.price:filters.urut==='tinggi'?b.price-a.price:order?(order.get(a.id)??0)-(order.get(b.id)??0):Date.parse(b.created_at)-Date.parse(a.created_at));},[products,filters,names,favorites,ranked,discovery,f.ids]);
  const [playingCard,setPlayingCard]=useState<{id:string;name:string;path:string}|null>(null);
  const [videoRatio,setVideoRatio]=useState(9/16);
  const videoDialog=useRef<HTMLDialogElement>(null),videoTrigger=useRef<HTMLButtonElement|null>(null);
  const backdropPress=useRef(false);
  function closeVideo(){
    const modal=videoDialog.current;
    modal?.querySelector('video')?.pause();
    if(modal?.open)modal.close();
    setPlayingCard(null);
    videoTrigger.current?.focus({preventScroll:true});
  }
  useLayoutEffect(()=>{
    if(playingCard&&!videoDialog.current?.open){videoDialog.current?.showModal();videoDialog.current?.querySelector<HTMLElement>('.catalog-video-panel')?.focus({preventScroll:true});}
  },[playingCard]);
  useEffect(()=>{if(selected&&playingCard)closeVideo();},[selected,playingCard]);
  useEffect(()=>{if(!playingCard||partial)return;if(!products.some(p=>p.id===playingCard.id&&productVideos(p).includes(playingCard.path)))closeVideo();},[products,playingCard,partial]);
  useEffect(()=>{const close=()=>{if(videoDialog.current?.open)closeVideo();};window.addEventListener('popstate',close);return()=>window.removeEventListener('popstate',close);},[]);
  const availableAudiences=Object.keys(audienceLabels).filter(v=>v!=='unknown'&&products.some(p=>p.audience===v));
  const savedEmpty=filters.kategori==='tersimpan'&&favorites.size===0;
  const quickLabel=({'hemat':'Di bawah Rp150 ribu','hemat100':'Di bawah Rp100 ribu','hemat300':'Di bawah Rp300 ribu','minggu':'Baru minggu ini','dilihat':'Terakhir dilihat'} as Record<string,string>)[filters.cepat]??'';
  const categoryHeading=categories.find(c=>c.slug===filters.kategori)?.name;
  const visibleCategories=categories.filter(c=>partial||products.some(p=>p.category_id===c.id&&matchesAudience(p.audience,filters.segmen)));
  const toolbar=<div className="catalog-toolbar">
    {(!home||toolbarHost===null)&&<input type="search" maxLength={catalogQueryLimit} aria-label="Cari produk atau kategori" placeholder="Cari produk…" value={query} onChange={e=>setQuery(e.target.value)}/>}
    <details className="catalog-filter"><summary><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h18l-7 8v6l-4 2v-8Z"/></svg>Filter{isAudience(filters.segmen)&&<span className="filter-selection"> · {audienceLabels[filters.segmen]}</span>} <span aria-hidden="true">⌄</span></summary>
      <div className="catalog-popover"><button type="button" className="text-link" onClick={e=>e.currentTarget.closest('details')?.removeAttribute('open')}>Tutup filter</button>
  {availableAudiences.length>1&&<div className="fashion-audiences" role="group" aria-label="Segmen fashion"><button className="chip" type="button" aria-pressed={!filters.segmen} onClick={()=>apply({segmen:'',kategori:''})}>Semua gaya</button>{availableAudiences.map(v=>isAudience(v)&&<button type="button" key={v} className="chip" aria-pressed={filters.segmen===v} onClick={()=>apply({segmen:v,kategori:''})}>{audienceLabels[v]}</button>)}</div>}
        <label>Urutan<select aria-label="Urutkan produk" value={!discovery.enabled&&filters.urut==='untukmu'?'baru':filters.urut} onChange={e=>apply({urut:e.target.value})}><option value="baru">Terbaru</option>{discovery.enabled&&<option value="untukmu">Untukmu</option>}<option value="rendah">Harga terendah</option><option value="tinggi">Harga tertinggi</option></select></label>
        <div className="catalog-quick"><strong>Filter cepat</strong><div className="chips">{[['hemat100','Di bawah Rp100 ribu'],['hemat','Di bawah Rp150 ribu'],['hemat300','Di bawah Rp300 ribu'],['minggu','Baru minggu ini'],...(discovery.enabled?[['dilihat','Terakhir dilihat']]:[])].map(([v,label])=><button className="chip" key={v} aria-pressed={filters.cepat===v} onClick={()=>{apply({cepat:filters.cepat===v?'':v});}}>{label}</button>)}</div></div>
        <div className="catalog-quick"><strong>Inspirasi</strong><button type="button" className="chip" disabled={partial||failed} onClick={e=>{looksTrigger.current=e.currentTarget;e.currentTarget.closest('details')?.removeAttribute('open');setFinderMode(false);setLooksOpen(true);}}>Shop The Look</button><button type="button" className="chip" disabled={partial||failed} onClick={e=>{looksTrigger.current=e.currentTarget;e.currentTarget.closest('details')?.removeAttribute('open');setFinderMode(true);setLooksOpen(true);}}>Fashion Finder</button></div>
        <div className="catalog-quick catalog-discovery-settings"><strong>Preferensi belanja</strong><label className="discovery-toggle"><input type="checkbox" checked={discovery.enabled} onChange={e=>{const enabled=e.target.checked;setDiscoveryEnabled(enabled);setDiscovery(readDiscovery());if(!enabled)apply({urut:filters.urut==='untukmu'?'baru':filters.urut,cepat:filters.cepat==='dilihat'?'':filters.cepat});}}/> Rekomendasi personal & riwayat</label><small>Hanya di perangkat ini. Tidak dikirim ke server.</small>{discovery.enabled&&<button type="button" className="text-link" onClick={()=>{clearDiscovery();setDiscovery(readDiscovery());}}>Hapus riwayat dilihat</button>}</div>
      </div>
    </details>
    <button type="button" className="catalog-grid-toggle" aria-label={'Tampilan grid: '+tabletColumns+' kolom. Ubah ke '+nextTabletColumns(tabletColumns)+' kolom'} title={'Ubah ke '+nextTabletColumns(tabletColumns)+' kolom'} onClick={cycleGrid}><GridDensityIcon columns={tabletColumns}/><span className="grid-column-count" aria-hidden="true">{tabletColumns}</span></button>
  </div>;
  return <section className="wrap catalog catalog-editorial" id="etalase" data-tablet-columns={tabletColumns} data-catalog-home={home?'true':undefined}>
  {home&&categoryHeading?<div className="category-heading"><h1>Rekomendasi {categoryHeading}</h1></div>:home?<div className="shelf-heading visually-hidden"><h1>{shelfTitle(heroTitle)}</h1>{heroDescription&&heroDescription!=='Kurasi fashion wanita, pria, dan aksesori pilihan untuk setiap gaya dan kesempatan.'&&<p>{heroDescription}</p>}</div>:<div className="catalog-heading"><h2>Etalase</h2></div>}
  {filters.kategori==='tersimpan'&&<div className="saved-filter-status"><span>Produk tersimpan</span><button type="button" className="text-link" onClick={()=>apply({kategori:''})}>Lihat semua</button></div>}
  {filters.kategori==='tersimpan'&&<details className="personal-collections" onToggle={e=>setCollectionsOpen(e.currentTarget.open)}><summary>Koleksi pribadi</summary>{collectionsOpen&&<DeferredContent><Suspense fallback={<p role="status">Memuat koleksi…</p>}><CollectionPanel products={products} saved={f.ids}/></Suspense></DeferredContent>}</details>}
  <div className="catalog-controls">{toolbarHost?createPortal(toolbar,toolbarHost):!home||toolbarHost===null?toolbar:null}
  <div className="fashion-categories" role="group" aria-label="Filter kategori"><button type="button" className="chip" aria-pressed={!filters.kategori} onClick={()=>apply({kategori:''})}>Semua</button>{visibleCategories.map(c=><button type="button" className="chip" key={c.slug} aria-pressed={filters.kategori===c.slug} onClick={()=>apply({kategori:c.slug})}>{c.name}</button>)}</div>
  </div><h2 className="visually-hidden">Daftar produk</h2><p className="catalog-feedback" role="status">{failed?'Etalase belum dapat dimuat.':partial?'Memuat produk lainnya…':[matches.length+' produk',quickLabel].filter(Boolean).join(' · ')}</p>
  {matches.length===0&&partial?<p role="status">Memuat produk lainnya…</p>:matches.length===0?<div className="empty"><h3>{failed?'Etalase sementara tidak tersedia':savedEmpty?'Belum ada produk tersimpan':filters.cepat==='dilihat'?(discovery.enabled?'Belum ada riwayat produk yang tersedia':'Aktifkan riwayat melalui Filter'):ranked?'Belum ada produk yang cocok':filters.q?'Tidak ada hasil untuk “'+filters.q+'”':products.length?'Tidak ada produk yang cocok dengan filter ini':'Belum ada produk'}</h3>{failed?<a className="btn alt" href="/">Muat ulang</a>:<button className="btn alt" onClick={()=>{setRanked(null);window.dispatchEvent(new Event('ootd-search-dismiss'));setQuery('');apply({q:'',kategori:'',segmen:'',cepat:'',urut:'baru'});}}>{savedEmpty?'Jelajahi etalase':'Hapus filter'}</button>}</div>:
  <div className="product-grid">{matches.slice(0,limit).map((p,i)=><article key={p.id} className={[p.status==='soldout'?'soldout':'',i>=initialCatalogLimit?'catalog-appended':''].filter(Boolean).join(' ')||undefined}><div className="card-media"><CardPhoto p={p} open={()=>openDetail(p)} priority={i===0} eager={i<4} columns={tabletColumns}/>{productVideos(p).length>0&&<button type="button" className="chip card-video" aria-label={'Putar video '+p.name} title="Putar video" onPointerEnter={()=>{void loadProductVideo().catch(()=>{});}} onClick={e=>{videoTrigger.current=e.currentTarget;setVideoRatio(9/16);setPlayingCard({id:p.id,name:p.name,path:productVideos(p)[0]});}}><svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></button>}</div><div className="fashion-card-copy"><h3 className="catalog-product-name"><a href={productHref(p.slug)} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();openDetail(p);}}}>{cardTitle(p.name)}</a></h3><div className="fashion-card-price"><b>{currency(p.price)}</b><button type="button" className="save" aria-label={(f.ids.includes(p.id)?'Hapus dari tersimpan ':'Simpan ')+p.name} aria-pressed={f.ids.includes(p.id)} onClick={()=>f.toggle(p.id)}><Bookmark active={f.ids.includes(p.id)}/></button></div>{p.status==='soldout'&&<span className="stock">Stok habis</span>}</div></article>)}</div>}
  {matches.length>0&&<CatalogMore key={JSON.stringify([filters,ranked?.ids,limit,matches.length>limit])} hasMore={matches.length>limit} partial={partial} failed={failed} onMore={loadNext}/>}

  {filters.kategori==='tersimpan'&&matches.length>0&&<a className="text-link" href={'https://wa.me/?text='+encodeURIComponent(matches.map(p=>p.name+' '+shareProduct(p.slug)).join('\n'))}>Bagikan daftar ke WhatsApp</a>}
  <dialog ref={looksDialog} className="shopping-looks-dialog" aria-label={finderMode?'Fashion Finder':'Shop The Look'} onClose={()=>{setLooksOpen(false);const filter=looksTrigger.current?.closest('details');if(filter)filter.open=true;looksTrigger.current?.focus({preventScroll:true});}}><div className="shopping-looks-heading"><h2>{finderMode?'Fashion Finder':'Shop The Look'}</h2><button type="button" className="chip" aria-label="Tutup inspirasi" onClick={()=>looksDialog.current?.close()}>×</button></div>{looksOpen&&<DeferredContent><Suspense fallback={<p role="status">Memuat inspirasi…</p>}>{finderMode?<FashionFinder products={products} categories={categories}/>:<CuratedLooks products={products} load={loadCuratedLooks}/>}</Suspense></DeferredContent>}</dialog>
  <dialog className="catalog-video-dialog" style={{'--video-ratio':videoRatio} as CSSProperties} ref={videoDialog} aria-label={playingCard?'Video '+playingCard.name:'Video produk'} onCancel={e=>{e.preventDefault();e.stopPropagation();closeVideo();}} onClose={e=>{if(e.target===e.currentTarget&&!e.currentTarget.open){setPlayingCard(null);videoTrigger.current?.focus({preventScroll:true});}}} onPointerDown={e=>{backdropPress.current=e.target===e.currentTarget;}} onPointerCancel={()=>{backdropPress.current=false;}} onClick={e=>{if(backdropPress.current&&e.target===e.currentTarget)closeVideo();backdropPress.current=false;}}>
    <div className="catalog-video-panel" tabIndex={-1}>
      <button type="button" className="catalog-video-dismiss" aria-label={playingCard?'Tutup video '+playingCard.name:'Tutup video'} title="Tutup video" onClick={closeVideo}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
      {playingCard&&<DeferredContent key={playingCard.id} fallback={<p className="catalog-video-status" role="status">Video gagal dimuat.</p>}><Suspense fallback={<p className="catalog-video-status" role="status">Memuat video…</p>}><ProductVideo key={playingCard.path} path={playingCard.path} popup onAspectRatio={setVideoRatio}/></Suspense></DeferredContent>}
    </div>
  </dialog>
  <dialog className="product-dialog" ref={dialog} aria-label={selected?.name??'Detail produk'} onPointerDown={e=>{detailBackdrop.current=e.target===e.currentTarget&&!(e.clientX>=e.currentTarget.getBoundingClientRect().left&&e.clientX<=e.currentTarget.getBoundingClientRect().right&&e.clientY>=e.currentTarget.getBoundingClientRect().top&&e.clientY<=e.currentTarget.getBoundingClientRect().bottom);}} onClick={e=>{if(detailBackdrop.current&&e.target===e.currentTarget)dialog.current?.close();detailBackdrop.current=false;}} onClose={e=>{if(e.target!==e.currentTarget)return;select(null);detailTrigger.current?.focus({preventScroll:true});}}><button type="button" autoFocus className="chip close detail-close" aria-label="Tutup" title="Tutup" onClick={()=>dialog.current?.close()}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>{selected&&<DeferredContent key={selected.id}><Suspense fallback={<p role="status">Memuat detail produk…</p>}><Details key={selected.id} p={selected} related={relatedProducts(selected.id,products,looks)} saved={f.ids.includes(selected.id)} toggle={()=>f.toggle(selected.id)}/></Suspense></DeferredContent>}</dialog></section>;
}
