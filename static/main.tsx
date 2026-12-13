import {createRoot} from 'react-dom/client';
import {lazy,Suspense,useEffect,useState} from 'react';
import {recordTraffic} from '../lib/public-edge';
import {StoreHeader,StoreFooter} from '../components/storefront';
import {Catalog,ProductDetails,preloadProductDetails} from '../components/shopping';
import {lookProducts} from '../lib/catalog-integrity';
import {relatedProducts} from '../lib/catalog-ui';
import {firstCatalogSize,publicCatalogFreshnessMs} from '../lib/public-catalog-fields';
import type {Product} from '../lib/catalog-types';
import {emptyCatalog,loadCatalog,loadProduct,loadSettings,loadLooks,readCatalogCache,readInitialCatalog,loadRelated} from './catalog';
import '../app/styles/tokens.css';
import '../app/styles/base.css';
import '../app/styles/storefront.css';
import './preview.css';
const AboutContent=lazy(()=>import('../components/about').then(m=>({default:m.AboutContent})));
const LookDetail=lazy(()=>import('../components/looks').then(m=>({default:m.LookDetail})));
const TermsContent=lazy(()=>import('../components/site-information').then(m=>({default:m.TermsContent})));
const ContactContent=lazy(()=>import('../components/site-information').then(m=>({default:m.ContactContent})));
const PrivacyContent=lazy(()=>import('../components/site-information').then(m=>({default:m.PrivacyContent})));
function App(){
 const q=new URLSearchParams(location.search),info=q.get('halaman')||null;
 const slug=info?null:q.get('produk'),outfit=info||slug?null:q.get('outfit');
 const [initial]=useState(()=>!outfit&&!info?(readInitialCatalog(slug)??(!slug?readCatalogCache():null)):null);
 const [data,setData]=useState(initial??emptyCatalog),[loading,setLoading]=useState(!initial),[partial,setPartial]=useState(Boolean(initial&&!slug&&!outfit&&((q.get('kategori')&&q.get('kategori')!=='tersimpan')||initial.initialReceived===firstCatalogSize)));
 useEffect(()=>{
  let active=true,busy=false,hasData=!!initial,lastRefresh=0;
  const refreshInterval=5*60*1000;
  let seed=!slug&&!outfit&&!q.get('kategori')&&initial?.initialReceived!==undefined?initial:undefined;
  if(info){
   if(info==='tentang')void loadSettings().then(settings=>{if(active)setData(d=>({...d,...settings}));}).catch(()=>{});
   setLoading(false);return()=>{active=false;};
  }
  const seededDetail=!!(slug&&initial?.initialReceived===1&&initial.products.length===1&&initial.products[0].slug===slug);
  const refresh=async()=>{
   if(busy||!active)return;busy=true;
   const firstSeed=seed;seed=undefined;
   try{
    const catalog=slug?await loadProduct(slug):await loadCatalog(!slug&&!outfit&&!hasData?first=>{
     if(active&&first.products.length){setData(first);setPartial(true);setLoading(false);hasData=true;}
    }:undefined,firstSeed);
    if(!active)return;
    if(outfit&&!slug&&!catalog.failed)catalog.looks=await loadLooks(catalog.products);
    if(!active)return;
    setData(catalog);setPartial(false);setLoading(false);hasData=!catalog.failed;if(hasData)lastRefresh=Date.now();

   }catch{
    if(active){
     const cached=!hasData&&!slug&&!outfit?readCatalogCache():null;
     const retainCurrent=hasData;
     setData(current=>cached??{...(retainCurrent?current:emptyCatalog),failed:true});
     hasData=retainCurrent||!!cached;
     setPartial(false);
     setLoading(false);
    }
   }finally{busy=false;}
  };
  if(seededDetail)lastRefresh=Date.now();else void refresh();
  const refreshIfStale=(wait:number)=>{if(document.visibilityState==='visible'&&Date.now()-lastRefresh>=wait)void refresh();};
  const onVisible=()=>refreshIfStale(publicCatalogFreshnessMs);
  const onRestore=(event:PageTransitionEvent)=>{if(event.persisted)onVisible();};
  const timer=!outfit?window.setInterval(()=>refreshIfStale(refreshInterval),refreshInterval):undefined;
  if(timer!==undefined){
   document.addEventListener('visibilitychange',onVisible);
   window.addEventListener('pageshow',onRestore);
  }
  return()=>{
   active=false;
   if(timer!==undefined){
    clearInterval(timer);
    document.removeEventListener('visibilitychange',onVisible);
    window.removeEventListener('pageshow',onRestore);
   }
  };
 },[info,outfit,slug,initial]);
 const p=data.products.find(p=>p.slug===slug),l=data.looks.find(l=>l.slug===outfit);
 const [related,setRelated]=useState<Product[]>([]);
 const productId=p?.id,categoryId=p?.category_id,productName=p?.name;
 useEffect(()=>{if(productName){const title=productName+' | OOTD';document.title=title;document.querySelector('meta[property="og:title"]')?.setAttribute('content',title);}},[productName]);
 useEffect(()=>{let active=true;if(p)void loadRelated(p).then(items=>{if(active)setRelated(items);}).catch(()=>{});return()=>{active=false;};},[productId,categoryId]);
 useEffect(()=>{if(!loading&&!data.failed&&!info&&!outfit&&(!slug||p))recordTraffic('view',slug);},[loading,data.failed,info,outfit,slug,productId]);
 const inner=!!(slug||outfit||info);
 return <><StoreHeader home={!inner}/><main id="main-content" className={inner?'wrap inner-page':undefined}>
 {inner&&<a className="back" href="/#etalase">← Etalase</a>}
 <Suspense fallback={<p role="status">Memuat halaman…</p>}>
 {info==='tentang'?<AboutContent description={data.description} disclosure={data.disclosure}/>:info==='syarat-penggunaan'?<TermsContent/>:info==='kontak'?<ContactContent/>:info==='kebijakan-privasi'?<PrivacyContent/>:inner?(loading?<p role="status">Memuat katalog…</p>:data.failed?<p role="alert">Katalog gagal dimuat.</p>:p?<ProductDetails p={p} related={related.length?related:relatedProducts(p.id,data.products,data.looks)}/>:l?<LookDetail look={l} products={lookProducts(l,data.products)}/>:<h1>Halaman tidak ditemukan</h1>):<>
 {loading?<section className="wrap catalog catalog-editorial" aria-busy="true"><div className="catalog-heading"><h1>Etalase</h1></div><p role="status">Memuat etalase…</p><div className="product-grid" aria-hidden="true">{[0,1,2,3].map(item=><div key={item} className="catalog-skeleton"/>)}</div></section>:<Catalog home recommendations={data.recommendations} heroTitle={data.title} heroDescription={data.description} products={data.products} categories={data.categories} looks={data.looks} failed={data.failed} partial={partial}/>}
 </>}
 </Suspense>
 </main><StoreFooter/></>;
}
const mount=()=>createRoot(document.getElementById('root')!).render(<App/>);
// Keep the server-rendered product visible until its interactive module is ready.
if(document.querySelector('[data-ootd-prerender] .product-details')){
 void preloadProductDetails().then(mount,mount);
}else{
 mount();
}
