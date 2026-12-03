import {createRoot} from 'react-dom/client';
import {useEffect,useState} from 'react';
import {StoreHeader,StoreFooter} from '../components/storefront';
import {AboutContent} from '../components/about';
import {Catalog,ProductDetails} from '../components/shopping';
import {LookDetail} from '../components/looks';
import {TermsContent,ContactContent} from '../components/site-information';
import {lookProducts} from '../lib/catalog-integrity';
import {relatedProducts} from '../lib/catalog-ui';
import type {Product} from '../lib/catalog-types';
import {emptyCatalog,loadCatalog,loadProduct,loadSettings,loadLooks,readCatalogCache,readInitialCatalog,loadRelated} from './catalog';
import '../app/styles/tokens.css';
import '../app/styles/base.css';
import '../app/styles/storefront.css';
import './preview.css';
function App(){
 const q=new URLSearchParams(location.search),slug=q.get('produk'),outfit=q.get('outfit'),info=q.get('halaman');
 const [initial]=useState(()=>!outfit&&!info?(readInitialCatalog(slug)??(!slug?readCatalogCache():null)):null);
 const [data,setData]=useState(initial??emptyCatalog),[loading,setLoading]=useState(!initial),[partial,setPartial]=useState(false);
 useEffect(()=>{
  let active=true,busy=false,hasData=!!initial,lastRefresh=0;
  const refreshInterval=5*60*1000;
  if(info){
   if(info==='tentang')void loadSettings().then(settings=>{if(active)setData(d=>({...d,...settings}));}).catch(()=>{});
   setLoading(false);return()=>{active=false;};
  }
  const refresh=async()=>{
   if(busy||!active)return;busy=true;
   try{
    const catalog=slug?await loadProduct(slug):await loadCatalog(!slug&&!outfit&&!hasData?first=>{
     if(active&&first.products.length){setData(first);setPartial(true);setLoading(false);hasData=true;}
    }:undefined);
    if(!active)return;
    if(outfit&&!slug&&!catalog.failed)catalog.looks=await loadLooks(catalog.products);
    if(!active)return;
    setData(catalog);setPartial(false);setLoading(false);hasData=!catalog.failed;if(hasData)lastRefresh=Date.now();

   }catch{
    if(active){const cached=!slug&&!outfit?readCatalogCache():null;setData(cached??{...emptyCatalog,failed:true});hasData=!!cached;setPartial(false);setLoading(false);}
   }finally{busy=false;}
  };
  void refresh();
  const tick=()=>{if(document.visibilityState==='visible'&&Date.now()-lastRefresh>=refreshInterval)void refresh();};
  const timer=!slug&&!outfit?window.setInterval(tick,refreshInterval):undefined;
  if(timer!==undefined)document.addEventListener('visibilitychange',tick);
  return()=>{active=false;if(timer!==undefined){clearInterval(timer);document.removeEventListener('visibilitychange',tick);}};
 },[info,outfit,slug,initial]);
 const p=data.products.find(p=>p.slug===slug),l=data.looks.find(l=>l.slug===outfit);
 const [related,setRelated]=useState<Product[]>([]);
 const productId=p?.id,categoryId=p?.category_id;
 useEffect(()=>{let active=true;if(p)void loadRelated(p).then(items=>{if(active)setRelated(items);}).catch(()=>{});return()=>{active=false;};},[productId,categoryId]);
 const inner=!!(slug||outfit||info);
 return <><StoreHeader home={!inner}/><main id="main-content" className={inner?'wrap inner-page':undefined}>
 {inner&&<a className="back" href="/#etalase">← Etalase</a>}
 {info==='tentang'?<AboutContent description={data.description} disclosure={data.disclosure}/>:info==='syarat-penggunaan'?<TermsContent/>:info==='kontak'?<ContactContent/>:info==='kebijakan-privasi'?<><h1>Kebijakan privasi</h1><p>OOTD menampilkan katalog publik dan menyimpan pilihan tema serta favorit pada browser. Katalog publik dan thumbnail disimpan sementara di perangkat untuk mempercepat pemuatan. Foto berasal dari Supabase. Tautan produk mengarah ke marketplace. Tidak ada pencatatan klik atau kunjungan oleh aplikasi saat ini.</p></>:inner?(loading?<p role="status">Memuat katalog…</p>:data.failed?<p role="alert">Katalog gagal dimuat.</p>:p?<ProductDetails p={p} related={related.length?related:relatedProducts(p.id,data.products,data.looks)}/>:l?<LookDetail look={l} products={lookProducts(l,data.products)}/>:<h1>Halaman tidak ditemukan</h1>):<>
 {loading?<section className="wrap catalog catalog-editorial" aria-busy="true"><div className="catalog-heading"><h1>Etalase</h1></div><p role="status">Memuat etalase…</p><div className="product-grid" aria-hidden="true">{[0,1,2,3].map(item=><div key={item} className="catalog-skeleton"/>)}</div></section>:<Catalog home heroTitle={data.title} heroDescription={data.description} products={data.products} categories={data.categories} looks={data.looks} failed={data.failed} partial={partial}/>}
 </>}
 </main><StoreFooter/></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
