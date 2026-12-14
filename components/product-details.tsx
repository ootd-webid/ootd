'use client';
import {lazy,Suspense,useState,useEffect,useRef} from 'react';
import {productVideos} from '../lib/media-library';
import {productHref} from '../lib/site-paths';
import {CatalogImage,useCatalogImage,warmCatalogPhoto} from './catalog-image';
import {productDetailParagraphs} from '../lib/seo-content';
import {AffiliateLink} from './attribution';
import {marketplaceLabels,marketplaces} from '../lib/affiliate-marketplace';
import {MarketplaceIcon} from './marketplace-icon';
import {shareProduct} from '../lib/attribution';
import {recordTraffic} from '../lib/public-edge';
import {clearLegacyDiscovery} from '../lib/local-discovery';
import type {Product} from '../lib/catalog-types';
import {stepPhotoIndex} from '../lib/catalog-ui';
import {Photo,Bookmark,currency} from './product-photo';
import {DeferredContent} from './deferred-content';
const ProductVideo=lazy(()=>import('./product-video'));
function Buy({p,detail=false}:{p:Product;detail?:boolean}){
  const available=marketplaces.filter(m=>m===p.marketplace||p.additional_marketplaces?.includes(m));
  return p.status==='soldout'?<button className="btn alt stock-disabled" disabled>Stok habis</button>:<div className="marketplace-purchase" data-count={available.length}>{available.map(m=><div key={m} className="marketplace-purchase-item" data-marketplace={m}><AffiliateLink className="btn" slug={p.slug} marketplace={m}><MarketplaceIcon marketplace={m}/><span className="marketplace-brand-label">{detail?'Beli di':'Lihat di'} {marketplaceLabels[m]}</span></AffiliateLink></div>)}</div>;
}
// A thumbnail shows a real, paused frame. Sign and load only when the tile is near the viewport.
function VideoThumbnail({product}:{product:Product}){
 const photo=product.product_images[0];
 const {ref,src,fail}=useCatalogImage(photo?'/foto/'+photo.id+'?size=small':'');
 return <span className="video-thumbnail-frame" aria-hidden="true">
  <span ref={ref}>{src&&<img src={src} alt="" width="44" height="44" onError={fail}/>}</span>
  <span className="video-thumbnail-play"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></span>
 </span>;
}
export default function Details({p,saved,toggle,related=[],full=false,onCompare}:{p:Product;saved:boolean;toggle:()=>void;related?:Product[];full?:boolean;onCompare?:()=>void}){
  useEffect(()=>{recordTraffic('view',p.slug);clearLegacyDiscovery();},[p.slug,p.id]);
  const videoIndex=p.product_images.length;
  const videos=productVideos(p);
  const total=videoIndex+videos.length;
  const [index,setIndex]=useState(0);
  const [viewerOpen,setViewerOpen]=useState(false);
  const start=useRef(0),viewerStart=useRef<number|null>(null),photoViewer=useRef<HTMLDialogElement>(null),expandButton=useRef<HTMLButtonElement>(null);
  const showingVideo=videos[index-videoIndex];
  useEffect(()=>{if(showingVideo)return;const connection=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;if(connection?.saveData||/2g|3g/.test(connection?.effectiveType??''))return;const adjacent=p.product_images[index+1]??p.product_images[index-1];if(!adjacent)return;const timer=setTimeout(()=>{void warmCatalogPhoto('/foto/'+adjacent.id).catch(()=>{});},250);return()=>clearTimeout(timer);},[p.product_images,index,showingVideo]);
  function movePhoto(direction:-1|1){setIndex(i=>stepPhotoIndex(i,videoIndex,direction));}
  function openPhotoViewer(){
    if(!p.product_images[index]||!photoViewer.current||photoViewer.current.open)return;
    photoViewer.current.showModal();setViewerOpen(true);
  }
  return <div className="details-grid product-details"><div className="detail-gallery" data-has-thumbnails={total>1}>
    <div className="detail-media">
      {showingVideo?<DeferredContent><Suspense fallback={<p role="status">Memuat video…</p>}><ProductVideo key={showingVideo} path={showingVideo}/></Suspense></DeferredContent>:<div onTouchStart={e=>start.current=e.touches[0].clientX} onTouchEnd={e=>{
        const delta=e.changedTouches[0].clientX-start.current;
        if(Math.abs(delta)>40){setIndex(i=>Math.max(0,Math.min(total-1,i+(delta<0?1:-1))));}
      }}><Photo p={p} index={index} priority smooth preview={!full&&index===0}/></div>}
      {!showingVideo&&videoIndex>1&&<><button type="button" className="gallery-step gallery-prev" aria-label="Geser foto sebelumnya" disabled={index===0} onClick={()=>setIndex(i=>Math.max(0,i-1))}>‹</button><button type="button" className="gallery-step gallery-next" aria-label="Geser foto berikutnya" disabled={index>=videoIndex-1} onClick={()=>setIndex(i=>Math.min(videoIndex-1,i+1))}>›</button></>}
      {!showingVideo&&p.product_images[index]&&<button type="button" ref={expandButton} className="detail-photo-expand" aria-label="Lihat foto layar penuh" title="Lihat foto layar penuh" onClick={openPhotoViewer}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg></button>}
    </div>
    <dialog ref={photoViewer} className="photo-viewer" aria-label={'Galeri foto '+p.name} onCancel={e=>e.stopPropagation()} onClose={e=>{e.stopPropagation();setViewerOpen(false);expandButton.current?.focus({preventScroll:true});}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();e.stopPropagation();movePhoto(e.key==='ArrowLeft'?-1:1);}}}>
      <header className="photo-viewer-header"><span className="photo-viewer-title">{p.name}</span><button type="button" className="photo-viewer-button" aria-label="Tutup layar penuh" title="Tutup layar penuh" onClick={()=>photoViewer.current?.close()}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>
      <div className="photo-viewer-image" onTouchStart={e=>{viewerStart.current=e.touches.length===1?e.touches[0].clientX:null;}} onTouchCancel={()=>{viewerStart.current=null;}} onTouchEnd={e=>{if(viewerStart.current===null)return;const delta=e.changedTouches[0].clientX-viewerStart.current;viewerStart.current=null;if(Math.abs(delta)>45)movePhoto(delta<0?1:-1);}}>
        {viewerOpen&&p.product_images[index]&&<Photo p={p} index={index} priority smooth/>}
      </div>
      <footer className="photo-viewer-controls">
        {videoIndex>1&&<button type="button" className="photo-viewer-button" aria-label="Foto sebelumnya" onClick={()=>movePhoto(-1)}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>}
        <span aria-live="polite">{Math.min(index+1,videoIndex)} / {videoIndex}</span>
        {videoIndex>1&&<button type="button" className="photo-viewer-button" aria-label="Foto berikutnya" onClick={()=>movePhoto(1)}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button>}
      </footer>
    </dialog>
    {total>1&&<div className="chips media-sequence" role="group" aria-label="Galeri produk">
      {p.product_images.map((image,i)=><button className="chip gallery-thumbnail" key={image.id} aria-label={'Lihat foto '+(i+1)} aria-pressed={index===i} onClick={()=>setIndex(i)}><Photo p={p} index={i} small/></button>)}
      {videos.map((path,i)=><button type="button" key={path} className="chip gallery-thumbnail video-thumbnail" aria-label={'Lihat video '+(i+1)} aria-pressed={index===videoIndex+i} onClick={()=>setIndex(videoIndex+i)}><VideoThumbnail product={p}/></button>)}
    </div>}
  </div>
    <div className="detail-copy"><div className="detail-summary">{full?<h1>{p.name}</h1>:<h2>{p.name}</h2>}<div className="detail-price-row"><p className="price">{currency(p.price)}</p><button className="btn alt detail-bookmark" aria-label={saved?'Tersimpan':'Simpan'} aria-pressed={saved} onClick={toggle}><Bookmark active={saved}/></button></div></div>
    <div className="detail-purchase"><Buy p={p} detail/></div><div className="detail-information"><div className="detail-attributes">{p.colors.length>0&&<div><strong>Warna</strong><div className="detail-attribute-values">{p.colors.map((color,i)=><span key={i}>{color}</span>)}</div></div>}{p.sizes.length>0&&<div><strong>Ukuran</strong><div className="detail-attribute-values">{p.sizes.map((size,i)=><span key={i}>{size}</span>)}</div></div>}</div><div className="product-description">{!full&&<h3 className="detail-description-title">Deskripsi Produk</h3>}{productDetailParagraphs(p.name,p.note).map((paragraph,i)=><p key={i}>{paragraph}</p>)}</div>
    {p.sizes.length>0&&<p className="detail-legacy-attributes">Ukuran · {p.sizes.join(', ')}</p>}{p.colors.length>0&&<p className="detail-legacy-attributes">Warna · {p.colors.join(', ')}</p>}
    {onCompare&&<button className="btn alt detail-compare" type="button" onClick={onCompare}>Bandingkan</button>}
    <p><a className="text-link" href={'https://wa.me/?text='+encodeURIComponent(p.name+' '+shareProduct(p.slug))} target="_blank" rel="noopener noreferrer">Kirim ke WhatsApp</a></p>{related.length>0&&<section className="related-products"><h3>Produk terkait</h3><ul className="related-grid">{related.map(item=><li key={item.id}><a href={productHref(item.slug)} aria-label={item.name+' · '+currency(item.price)}><CatalogImage path={item.product_images[0]?'/foto/'+item.product_images[0].id+'?size=small':''} alt="" lazy/><span className="related-name">{item.name}</span><span className="related-price">{currency(item.price)}</span></a></li>)}</ul></section>}</div></div></div>;
}
