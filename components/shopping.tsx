'use client';
import {productVideos} from '../lib/media-library';
import {publicVideo} from '../static/catalog';
import {productHref} from '../lib/site-paths';
import {CatalogImage} from './catalog-image';
import {photoAlt} from '../lib/seo-content';
import {AffiliateLink} from './attribution';
import {shareProduct} from '../lib/attribution';
import {recordTraffic} from '../lib/public-edge';
import {useState,useEffect,useRef,useMemo} from 'react';
import type {Product,Look} from '../lib/catalog-types';
import {audienceLabels,matchesAudience,isAudience} from '../supabase/functions/ootd-caption/audience';
import {relatedProducts,readCatalogFilters,readTabletColumns,nextTabletColumns,tabletColumnsKey,stepPhotoIndex,type TabletColumns} from '../lib/catalog-ui';
const shops:Record<string,string>={shopee:'Shopee',tiktok_shop:'TikTok Shop',tokopedia:'Tokopedia'};
export function currency(value:number){return 'Rp'+value.toLocaleString('id-ID');}
function savedIds():string[]{
  try {const value=JSON.parse(localStorage.getItem('ootd-saved')??'[]');return Array.isArray(value)?value.filter(v=>typeof v==='string'):[];}catch{return [];}
}
function useFavorites(){
  const [ids,setIds]=useState<string[]>([]);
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
function Bookmark({active=false}:{active?:boolean}){return <svg viewBox="0 0 24 24" width="20" height="20" fill={active?'currentColor':'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1Z"/></svg>;}
function MarketplaceLabel({p}:{p:Product}){return <span className="product-rating">{shops[p.marketplace]}</span>;}
function Photo({p,index=0,small=false,priority=false,lazy=small}:{p:Product;index?:number;small?:boolean;priority?:boolean;lazy?:boolean}){
  const image=p.product_images[index];
  const path=image?'/foto/'+image.id+(small?'?size=small':''):'';
  return <CatalogImage path={path} alt={photoAlt(p,image?.alt,index)} priority={priority} lazy={lazy}/>;
}
function CardPhoto({p,open,priority=false}:{p:Product;open:()=>void;priority?:boolean}){
  const [second,setSecond]=useState(false);const start=useRef<number|null>(null);const swiped=useRef(false);
  return <a className="card-photo-link" href={productHref(p.slug)} onPointerEnter={e=>{if(e.pointerType==='mouse'&&p.product_images.length>1)setSecond(true);}} onPointerLeave={e=>{if(e.pointerType==='mouse')setSecond(false);}} onTouchStart={e=>{start.current=e.touches[0].clientX;swiped.current=false;}} onTouchEnd={e=>{if(start.current===null)return;const delta=e.changedTouches[0].clientX-start.current;start.current=null;if(Math.abs(delta)>40&&p.product_images.length>1){swiped.current=true;setSecond(delta<0);}}} onTouchCancel={()=>{start.current=null;swiped.current=false;}} onClick={e=>{if(swiped.current){swiped.current=false;e.preventDefault();return;}if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();open();}}}><Photo p={p} index={second?1:0} lazy priority={priority}/></a>;
}
function Buy({p,detail=false}:{p:Product;detail?:boolean}){
  return p.status==='soldout'?<button className="btn alt stock-disabled" disabled>Stok habis</button>:<AffiliateLink className="btn" slug={p.slug}>{detail?'Beli di':'Lihat di'} {shops[p.marketplace]}</AffiliateLink>;
}
function ProductVideo({path,inline=false,onClose,closeLabel='Tutup video'}:{path:string;inline?:boolean;onClose?:()=>void;closeLabel?:string}){
 const [url,setUrl]=useState(''),[failed,setFailed]=useState(false),[playing,setPlaying]=useState(false),[muted,setMuted]=useState(false),[repeat,setRepeat]=useState(false),[time,setTime]=useState(0),[duration,setDuration]=useState(0);
 const player=useRef<HTMLVideoElement>(null),frame=useRef<HTMLDivElement>(null);
 const [controlsVisible,setControlsVisible]=useState(true);
 const hideTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const pointerActive=useRef(false);
 function clearHide(){if(hideTimer.current!==null){clearTimeout(hideTimer.current);hideTimer.current=null;}}
 function scheduleHide(){
  clearHide();
  if(!player.current||player.current.paused||pointerActive.current)return;
  hideTimer.current=setTimeout(()=>{
   if(!player.current?.paused&&!pointerActive.current&&!frame.current?.querySelector(':focus-visible'))setControlsVisible(false);
  },2500);
 }
 function revealControls(){setControlsVisible(true);scheduleHide();}
 function toggleControls(){
  if(!player.current||player.current.paused){revealControls();return;}
  if(controlsVisible){clearHide();setControlsVisible(false);}else revealControls();
 }
 useEffect(()=>()=>{if(hideTimer.current!==null)clearTimeout(hideTimer.current);},[]);
 useEffect(()=>{
  if(playing){revealControls();}else{clearHide();setControlsVisible(true);}
  return clearHide;
 },[playing]);
 useEffect(()=>{
  let active=true;let objectUrl='';
  void import('../lib/video-cache').then(({openProductVideo})=>openProductVideo(path,()=>publicVideo(path))).then(value=>{
   if(value.startsWith('blob:'))objectUrl=value;
   if(active){setUrl(value);setFailed(!value);}else if(objectUrl)URL.revokeObjectURL(objectUrl);
  }).catch(()=>{if(active)setFailed(true);});
  return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[path]);
 useEffect(()=>{
  const v=player.current;if(!v||!url)return;
  // Do not silently mute: a rejected unmuted start leaves the visible play control available.
  const play=()=>{if(document.visibilityState==='visible')void v.play().catch(()=>{});};
  const automatic=inline||(!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&!(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData);
  if(automatic)play();
  const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{if(entries[0]&&entries[0].intersectionRatio<0.1)v.pause();},{threshold:0.1}):null;
  observer?.observe(v);
  const visibility=()=>{if(document.visibilityState!=='visible')v.pause();};
  document.addEventListener('visibilitychange',visibility);
  return()=>{observer?.disconnect();document.removeEventListener('visibilitychange',visibility);v.pause();};
 },[url,inline]);
 function togglePlay(){const v=player.current;if(!v)return;if(v.paused)void v.play().catch(()=>{});else v.pause();}
 function toggleMute(){const v=player.current;if(v){v.muted=!v.muted;setMuted(v.muted);}}
 function toggleRepeat(){const v=player.current;if(v){v.loop=!v.loop;setRepeat(v.loop);}}
 function fullscreen(){const el=frame.current;if(!el)return;if(document.fullscreenElement){void document.exitFullscreen().catch(()=>{});return;}if(el.requestFullscreen){void el.requestFullscreen().catch(()=>{});return;}const v=player.current as (HTMLVideoElement&{webkitEnterFullscreen?:()=>void})|null;v?.webkitEnterFullscreen?.();}
 const controlIcon=(d:string)=><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d}/></svg>;
 return <div className="media-player" ref={frame} data-controls-visible={controlsVisible} tabIndex={0} aria-label="Pemutar video"
  onPointerMove={e=>{if(e.pointerType==='mouse'&&!pointerActive.current)revealControls();}}
  onPointerDownCapture={()=>{pointerActive.current=true;clearHide();}}
  onPointerUpCapture={()=>{pointerActive.current=false;scheduleHide();}}
  onPointerCancelCapture={()=>{pointerActive.current=false;scheduleHide();}}
  onLostPointerCapture={()=>{pointerActive.current=false;scheduleHide();}}
  onFocus={e=>{if(e.target.matches(':focus-visible'))revealControls();}}
  onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))scheduleHide();}}
  onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key===' '||e.key==='Enter')){e.preventDefault();revealControls();}}}>
  {url&&!failed?<><video ref={player} aria-label="Video produk" playsInline preload="metadata" src={url} className="product-video" onClick={toggleControls} onError={()=>setFailed(true)} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)} onVolumeChange={e=>setMuted(e.currentTarget.muted||e.currentTarget.volume===0)} onTimeUpdate={e=>setTime(e.currentTarget.currentTime)} onDurationChange={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)}/>
   <div className="video-controls" role="group" aria-label="Kontrol video">
    <input type="range" className="video-progress" aria-label="Posisi video" min={0} max={duration||1} step={0.1} value={Math.min(time,duration||1)} disabled={!duration} onChange={e=>{const v=player.current;if(v){v.currentTime=Number(e.target.value);setTime(v.currentTime);revealControls();}}}/>
    <div className="video-control-row">
     <button type="button" aria-label={playing?'Jeda video':'Putar video'} title={playing?'Jeda':'Putar'} onClick={()=>{togglePlay();revealControls();}}>{controlIcon(playing?'M9 5v14M15 5v14':'m8 5 11 7-11 7Z')}</button>
     <button type="button" aria-label={muted?'Aktifkan suara':'Matikan suara'} title={muted?'Aktifkan suara':'Matikan suara'} aria-pressed={muted} onClick={()=>{toggleMute();revealControls();}}>{controlIcon(muted?'M3 9v6h4l5 4V5L7 9H3m13 1 5 5m0-5-5 5':'M3 9v6h4l5 4V5L7 9H3m13-1a6 6 0 0 1 0 8m2-10a9 9 0 0 1 0 12')}</button>
     <button type="button" className="video-repeat" aria-label="Ulangi video" title={repeat?'Repeat aktif':'Repeat nonaktif'} aria-pressed={repeat} onClick={()=>{toggleRepeat();revealControls();}}>{controlIcon('m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3')}</button>
     <button type="button" aria-label="Video layar penuh" title="Layar penuh" onClick={()=>{fullscreen();revealControls();}}>{controlIcon('M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5')}</button>
    </div>
   </div></>:<p role="status">{failed?'Video belum dapat diputar.':'Memuat video…'}</p>}
  {onClose&&<button type="button" className="card-video-close" aria-label={closeLabel} title="Kembali ke foto" onClick={onClose}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>}
 </div>;
}
// A thumbnail shows a real, paused frame. Sign and load only when the tile is near the viewport.
function VideoThumbnail({path}:{path:string}){
 const tile=useRef<HTMLSpanElement>(null);
 const [visible,setVisible]=useState(false),[url,setUrl]=useState(''),[ready,setReady]=useState(false);
 useEffect(()=>{
  if(visible||!tile.current)return;
  if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'120px'});
  observer.observe(tile.current);return()=>observer.disconnect();
 },[visible]);
 useEffect(()=>{
  if(!visible)return;let active=true;
  setUrl('');setReady(false);
  void publicVideo(path).then(src=>{if(active&&src)setUrl(src+'#t=0.1');}).catch(()=>{});
  return()=>{active=false;};
 },[path,visible]);
 return <span ref={tile} className="video-thumbnail-frame" aria-hidden="true">
  {url&&<video className="video-thumbnail-preview" data-ready={ready} src={url} muted playsInline preload="metadata" tabIndex={-1}
    onLoadedMetadata={e=>{const v=e.currentTarget;if(Number.isFinite(v.duration)&&v.duration>0){try{v.currentTime=Math.min(0.1,v.duration/2);}catch{}}}}
    onLoadedData={()=>setReady(true)} onSeeked={()=>setReady(true)} onError={()=>setReady(false)}/>}
  <span className="video-thumbnail-play"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></span>
 </span>;
}
function Details({p,saved,toggle,related=[],full=false}:{p:Product;saved:boolean;toggle:()=>void;related?:Product[];full?:boolean}){
  useEffect(()=>{recordTraffic('view',p.slug);},[p.slug]);
  const videoIndex=p.product_images.length;
  const videos=productVideos(p);
  const total=videoIndex+videos.length;
  const [index,setIndex]=useState(0);
  const [viewerOpen,setViewerOpen]=useState(false);
  const start=useRef(0),viewerStart=useRef<number|null>(null),photoViewer=useRef<HTMLDialogElement>(null),expandButton=useRef<HTMLButtonElement>(null);
  const showingVideo=videos[index-videoIndex];
  function movePhoto(direction:-1|1){setIndex(i=>stepPhotoIndex(i,videoIndex,direction));}
  function openPhotoViewer(){
    if(!p.product_images[index]||!photoViewer.current||photoViewer.current.open)return;
    photoViewer.current.showModal();setViewerOpen(true);
  }
  return <div className="details-grid product-details"><div className="detail-gallery">
    <div className="detail-media">
      {showingVideo?<ProductVideo key={showingVideo} path={showingVideo}/>:<div onTouchStart={e=>start.current=e.touches[0].clientX} onTouchEnd={e=>{
        const delta=e.changedTouches[0].clientX-start.current;
        if(Math.abs(delta)>40){setIndex(i=>Math.max(0,Math.min(total-1,i+(delta<0?1:-1))));}
      }}><Photo p={p} index={index} priority={full&&index===0}/></div>}
      {!showingVideo&&p.product_images[index]&&<button type="button" ref={expandButton} className="detail-photo-expand" aria-label="Lihat foto layar penuh" title="Lihat foto layar penuh" onClick={openPhotoViewer}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg></button>}
    </div>
    <dialog ref={photoViewer} className="photo-viewer" aria-label={'Galeri foto '+p.name} onCancel={e=>e.stopPropagation()} onClose={e=>{e.stopPropagation();setViewerOpen(false);expandButton.current?.focus();}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();e.stopPropagation();movePhoto(e.key==='ArrowLeft'?-1:1);}}}>
      <header className="photo-viewer-header"><span className="photo-viewer-title">{p.name}</span><button type="button" className="photo-viewer-button" aria-label="Tutup layar penuh" title="Tutup layar penuh" onClick={()=>photoViewer.current?.close()}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>
      <div className="photo-viewer-image" onTouchStart={e=>{viewerStart.current=e.touches.length===1?e.touches[0].clientX:null;}} onTouchCancel={()=>{viewerStart.current=null;}} onTouchEnd={e=>{if(viewerStart.current===null)return;const delta=e.changedTouches[0].clientX-viewerStart.current;viewerStart.current=null;if(Math.abs(delta)>45)movePhoto(delta<0?1:-1);}}>
        {viewerOpen&&p.product_images[index]&&<Photo p={p} index={index} priority/>}
      </div>
      <footer className="photo-viewer-controls">
        {videoIndex>1&&<button type="button" className="photo-viewer-button" aria-label="Foto sebelumnya" onClick={()=>movePhoto(-1)}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>}
        <span aria-live="polite">{Math.min(index+1,videoIndex)} / {videoIndex}</span>
        {videoIndex>1&&<button type="button" className="photo-viewer-button" aria-label="Foto berikutnya" onClick={()=>movePhoto(1)}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>}
      </footer>
    </dialog>
    {total>1&&<div className="chips media-sequence" role="group" aria-label="Galeri produk">
      {p.product_images.map((image,i)=><button className="chip gallery-thumbnail" key={image.id} aria-label={'Lihat foto '+(i+1)} aria-pressed={index===i} onClick={()=>setIndex(i)}><Photo p={p} index={i} small/></button>)}
      {videos.map((path,i)=><button type="button" key={path} className="chip gallery-thumbnail video-thumbnail" aria-label={'Lihat video '+(i+1)} aria-pressed={index===videoIndex+i} onClick={()=>setIndex(videoIndex+i)}><VideoThumbnail path={path}/></button>)}
    </div>}
  </div>
    <div className="detail-copy">{full?<h1>{p.name}</h1>:<h2>{p.name}</h2>}<MarketplaceLabel p={p}/>{p.product_images[0]?.alt?.startsWith('Visual AI: ')&&<small>Foto utama ditata dengan AI · foto asli tersedia di galeri</small>}<p className="price">{currency(p.price)}</p>
    <div className="detail-purchase"><div className="chips"><Buy p={p} detail/><button className="btn alt detail-bookmark" aria-label={saved?'Tersimpan':'Simpan'} aria-pressed={saved} onClick={toggle}><Bookmark active={saved}/></button></div><small>Tautan afiliasi</small></div>{p.price_checked_at&&<p>Harga dicek {new Date(p.price_checked_at).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'})}.</p>}<p>Harga bisa berubah di marketplace.</p><p>{p.note}</p>
    {p.sizes.length>0&&<p>Ukuran · {p.sizes.join(', ')}</p>}{p.colors.length>0&&<p>Warna · {p.colors.join(', ')}</p>}
    <p><a className="text-link" href={'https://wa.me/?text='+encodeURIComponent(p.name+' '+shareProduct(p.slug))} target="_blank" rel="noopener noreferrer">Kirim ke WhatsApp</a></p>{related.length>0&&<section className="related-products"><h3>Produk terkait</h3><ul className="related-grid">{related.map(item=><li key={item.id}><a href={productHref(item.slug)} aria-label={item.name+' · '+currency(item.price)}><CatalogImage path={item.product_images[0]?'/foto/'+item.product_images[0].id+'?size=small':''} alt="" lazy/><span className="related-name">{item.name}</span><span className="related-price">{currency(item.price)}</span></a></li>)}</ul></section>}</div></div>;
}
export function ProductDetails({p,related=[]}:{p:Product;related?:Product[]}){const f=useFavorites();return <Details full p={p} related={related} saved={f.ids.includes(p.id)} toggle={()=>f.toggle(p.id)}/>;}
function GridDensityIcon({columns}:{columns:TabletColumns}){
 const size=20/columns,gap=2,cell=size-gap;
 return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.35" aria-hidden="true">{Array.from({length:columns*2},(_,i)=><rect key={i} x={3+(i%columns)*size} y={2+(Math.floor(i/columns))*10} width={cell} height={8} rx=".8"/>)}</svg>;
}
export function Catalog({products,categories,failed,looks=[],home=false,partial=false,heroTitle='Temukan Gaya Terbaikmu',heroDescription='Kurasi fashion wanita, pria, dan aksesori pilihan untuk setiap gaya dan kesempatan.'}:{heroTitle?:string;heroDescription?:string;partial?:boolean;home?:boolean;products:Product[];categories:{id:string;name:string;slug:string}[];failed:boolean;looks?:Look[]}){
  const f=useFavorites();
  const [filters,setFilters]=useState(()=>readCatalogFilters(new URLSearchParams(typeof location==='undefined'?'':location.search),categories.map(c=>c.slug)));
  const [query,setQuery]=useState(filters.q);const [limit,setLimit]=useState(12);
  const [tabletColumns,setTabletColumns]=useState<TabletColumns>(()=>{try{return readTabletColumns(localStorage.getItem(tabletColumnsKey));}catch{return 2;}});
  function cycleGrid(){const next=nextTabletColumns(tabletColumns);setTabletColumns(next);try{localStorage.setItem(tabletColumnsKey,String(next));}catch{}}

  useEffect(()=>{const sync=(event:Event)=>{const value=(event as CustomEvent).detail;if(typeof value==='string')setQuery(value.slice(0,200));};window.addEventListener('ootd-header-search',sync);return()=>window.removeEventListener('ootd-header-search',sync);},[]);
  const [selected,select]=useState<Product|null>(null);const dialog=useRef<HTMLDialogElement>(null);
  const categoryKey=JSON.stringify(categories.map(c=>c.slug));
  useEffect(()=>{const sync=()=>{const u=new URL(location.href).searchParams;const state=readCatalogFilters(u,JSON.parse(categoryKey) as string[]);setFilters(state);setQuery(state.q);setLimit(12);};sync();window.addEventListener('popstate',sync);return()=>window.removeEventListener('popstate',sync);},[categoryKey]);
  function apply(patch:Partial<typeof filters>,replace=false){const next={...filters,...patch};setFilters(next);setLimit(12);const url=new URL(location.href);for(const [k,v] of Object.entries(next)){if(v&&!(k==='urut'&&v==='baru'))url.searchParams.set(k,v);else url.searchParams.delete(k);}if(replace)history.replaceState(null,'',url);else history.pushState(null,'',url);window.dispatchEvent(new Event('ootd-catalog-filters'));}
  useEffect(()=>{if(query===filters.q)return;const timer=setTimeout(()=>apply({q:query},true),250);return()=>clearTimeout(timer);},[query,filters]);
  useEffect(()=>{if(selected&&!dialog.current?.open)dialog.current?.showModal();},[selected]);
  useEffect(()=>{if(!selected||partial)return;const current=products.find(p=>p.id===selected.id);if(!current){dialog.current?.close();select(null);}else if(current!==selected)select(current);},[products,selected,partial]);
  const names=useMemo(()=>new Map(categories.map(c=>[c.id,c])),[categories]);
  const favorites=useMemo(()=>new Set(f.ids),[f.ids]);
  const matches=useMemo(()=>{const query=filters.q.toLocaleLowerCase('id').trim();return products.filter(p=>{
    const cat=names.get(p.category_id);
    return matchesAudience(p.audience,filters.segmen)&&(!filters.kategori||(filters.kategori==='tersimpan'?favorites.has(p.id):filters.kategori===cat?.slug))&&
      (!query||(p.name+' '+(cat?.name??'')+' '+p.note).toLocaleLowerCase('id').includes(query))&&
      (filters.cepat!=='hemat'||p.price<150000)&&(filters.cepat!=='minggu'||Date.now()-Date.parse(p.created_at)<7*86400000);
  }).sort((a,b)=>filters.urut==='rendah'?a.price-b.price:filters.urut==='tinggi'?b.price-a.price:Date.parse(b.created_at)-Date.parse(a.created_at));},[products,filters,names,favorites]);
  const [playingCard,setPlayingCard]=useState<string|null>(null);
  useEffect(()=>{if(selected)setPlayingCard(null);},[selected]);
  const availableAudiences=Object.keys(audienceLabels).filter(v=>v!=='unknown'&&products.some(p=>p.audience===v));
  const hero=useMemo(()=>home?products.filter(p=>p.status==='active'&&p.product_images.length>0).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||a.id.localeCompare(b.id))[0]:undefined,[home,products]);
  const categoryHeading=categories.find(c=>c.slug===filters.kategori)?.name;
  const visibleCategories=categories.filter(c=>partial||products.some(p=>p.category_id===c.id&&matchesAudience(p.audience,filters.segmen)));
  return <section className="wrap catalog catalog-editorial" id="etalase" data-tablet-columns={tabletColumns} data-catalog-home={home?'true':undefined}>
  {home&&categoryHeading?<div className="category-heading"><h1>Rekomendasi {categoryHeading}</h1></div>:home?<div className="fashion-hero"><div className="hero-copy"><span>Inspirasi fashion &amp; gaya hidup</span><h1>{heroTitle==='Temukan Gaya Terbaikmu'?<>Temukan Gaya <em>Terbaikmu</em></>:heroTitle}</h1><p>{heroDescription}</p></div>{hero&&<div className="hero-photo" aria-hidden="true" data-product-id={hero.id}><CatalogImage path={'/foto/'+hero.product_images[0].id+'?size=small'} alt="" lazy/></div>}</div>:<div className="catalog-heading"><h2>Etalase</h2></div>}
  {filters.kategori==='tersimpan'&&<div className="saved-filter-status"><span>Produk tersimpan</span><button type="button" className="text-link" onClick={()=>apply({kategori:''})}>Lihat semua</button></div>}
  <div className="catalog-controls"><div className="catalog-toolbar">
    <input type="search" aria-label="Cari produk atau kategori" placeholder="Cari produk…" value={query} onChange={e=>setQuery(e.target.value)}/>
    <details className="catalog-filter"><summary><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h18l-7 8v6l-4 2v-8Z"/></svg>Filter{isAudience(filters.segmen)&&<span className="filter-selection"> · {audienceLabels[filters.segmen]}</span>} <span aria-hidden="true">⌄</span></summary>
      <div className="catalog-popover"><button type="button" className="text-link" onClick={e=>e.currentTarget.closest('details')?.removeAttribute('open')}>Tutup filter</button>
  {availableAudiences.length>1&&<div className="fashion-audiences" aria-label="Segmen fashion"><button className="chip" type="button" aria-pressed={!filters.segmen} onClick={()=>apply({segmen:'',kategori:''})}>Semua gaya</button>{availableAudiences.map(v=>isAudience(v)&&<button type="button" key={v} className="chip" aria-pressed={filters.segmen===v} onClick={()=>apply({segmen:v,kategori:''})}>{audienceLabels[v]}</button>)}</div>}
        <label>Urutan<select aria-label="Urutkan produk" value={filters.urut} onChange={e=>apply({urut:e.target.value})}><option value="baru">Terbaru</option><option value="rendah">Harga terendah</option><option value="tinggi">Harga tertinggi</option></select></label>
        <div className="catalog-quick"><div className="chips">{[['hemat','Di bawah Rp150 ribu'],['minggu','Baru minggu ini']].map(([v,label])=><button className="chip" key={v} aria-pressed={filters.cepat===v} onClick={()=>{apply({cepat:filters.cepat===v?'':v});}}>{label}</button>)}</div></div>
      </div>
    </details>
    <button type="button" className="catalog-grid-toggle" aria-label={'Tampilan grid: '+tabletColumns+' kolom. Ubah ke '+nextTabletColumns(tabletColumns)+' kolom'} title={'Ubah ke '+nextTabletColumns(tabletColumns)+' kolom'} onClick={cycleGrid}><GridDensityIcon columns={tabletColumns}/><span className="grid-column-count" aria-hidden="true">{tabletColumns}</span></button>
  </div>

  <div className="fashion-categories" aria-label="Filter kategori"><button type="button" className="chip" aria-pressed={!filters.kategori} onClick={()=>apply({kategori:''})}>Semua</button>{visibleCategories.map(c=><button type="button" className="chip" key={c.slug} aria-pressed={filters.kategori===c.slug} onClick={()=>apply({kategori:c.slug})}>{c.name}</button>)}</div>
  </div><p className="catalog-feedback" role="status">{failed?'Etalase belum dapat dimuat.':partial?'Memuat produk lainnya…':matches.length+' produk'}</p>
  {matches.length===0&&partial?<p role="status">Memuat produk lainnya…</p>:matches.length===0?<div className="empty"><h3>{failed?'Etalase sementara tidak tersedia':(products.length?'Tidak ada hasil untuk filter ini.':'Belum ada produk.')}</h3>{failed?<a className="btn alt" href="/">Muat ulang</a>:<button className="btn alt" onClick={()=>{setQuery('');apply({q:'',kategori:'',segmen:'',cepat:'',urut:'baru'});}}>Hapus filter</button>}</div>:
  <div className="product-grid">{matches.slice(0,limit).map((p,i)=><article key={p.id} className={p.status==='soldout'?'soldout':undefined}><div className="card-media">{playingCard===p.id&&productVideos(p)[0]?<div className="card-inline-player"><ProductVideo key={productVideos(p)[0]} path={productVideos(p)[0]} inline onClose={()=>setPlayingCard(null)} closeLabel={'Tutup video '+p.name}/></div>:<><CardPhoto p={p} open={()=>select(p)} priority={i<2}/>{productVideos(p).length>0&&<button type="button" className="chip card-video" aria-label={'Putar video '+p.name} title="Putar video" onClick={()=>setPlayingCard(p.id)}><svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></button>}</>}</div><div className="fashion-card-copy"><h3 className="catalog-product-name"><a href={productHref(p.slug)} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();select(p);}}}>{p.name}</a></h3><MarketplaceLabel p={p}/><div className="fashion-card-price"><b>{currency(p.price)}</b><button type="button" className="save" aria-label={(f.ids.includes(p.id)?'Hapus dari tersimpan ':'Simpan ')+p.name} aria-pressed={f.ids.includes(p.id)} onClick={()=>f.toggle(p.id)}><Bookmark active={f.ids.includes(p.id)}/></button></div>{p.status==='soldout'&&<span className="stock">Stok habis</span>}</div></article>)}</div>}
  {matches.length>limit&&<button className="btn alt" onClick={()=>setLimit(limit+24)}>Muat lagi</button>}
  {filters.kategori==='tersimpan'&&matches.length>0&&<a className="text-link" href={'https://wa.me/?text='+encodeURIComponent(matches.map(p=>p.name+' '+shareProduct(p.slug)).join('\n'))}>Bagikan daftar ke WhatsApp</a>}
  <dialog className="product-dialog" ref={dialog} aria-label={selected?.name??'Detail produk'} onClose={e=>{if(e.target!==e.currentTarget)return;select(null);}}><button type="button" autoFocus className="chip close detail-close" aria-label="Tutup" title="Tutup" onClick={()=>dialog.current?.close()}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>{selected&&<Details key={selected.id} p={selected} related={relatedProducts(selected.id,products,looks)} saved={f.ids.includes(selected.id)} toggle={()=>f.toggle(selected.id)}/>}</dialog></section>;
}
