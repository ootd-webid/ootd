import {createRoot} from 'react-dom/client';
import {useEffect,useState} from 'react';
import {StoreHeader,StoreFooter} from '../components/storefront';
import {AboutContent} from '../components/about';
import {Catalog,ProductDetails} from '../components/shopping';
import {LookDetail} from '../components/looks';
import {TermsContent,ContactContent} from '../components/site-information';
import {lookProducts} from '../lib/catalog-integrity';
import {relatedProducts} from '../lib/catalog-ui';
import {emptyCatalog,loadCatalog,loadSettings,loadLooks} from './catalog';
import '../app/styles/tokens.css';
import '../app/styles/base.css';
import '../app/styles/storefront.css';
import './preview.css';
function App(){
 const q=new URLSearchParams(location.search),slug=q.get('produk'),outfit=q.get('outfit'),info=q.get('halaman');
 const [data,setData]=useState(emptyCatalog),[loading,setLoading]=useState(true);
 useEffect(()=>{
  let active=true;
  if(info){
   if(info==='tentang')void loadSettings().then(settings=>{if(active)setData(d=>({...d,...settings}));}).catch(()=>{});
   setLoading(false);
   return()=>{active=false;};
  }
  void (async()=>{
   try{
    const catalog=await loadCatalog();
    if(!active)return;
    // Legacy direct outfit links still work; ordinary catalog and product routes do not wait.
    if(outfit&&!slug&&!catalog.failed)catalog.looks=await loadLooks(catalog.products);
    if(!active)return;
    setData(catalog);
    setLoading(false);
    if(!outfit&&!catalog.failed){
     void loadLooks(catalog.products).then(looks=>{if(active)setData(d=>({...d,looks}));}).catch(()=>{});
    }
   }catch{if(active){setData({...emptyCatalog,failed:true});setLoading(false);}}
  })();
  return()=>{active=false;};
 },[info,outfit,slug]);
 const p=data.products.find(p=>p.slug===slug),l=data.looks.find(l=>l.slug===outfit);
 const inner=!!(slug||outfit||info);
 return <><StoreHeader/><main id="main-content" className={inner?'wrap inner-page':undefined}>
 {inner&&<a className="back" href="/#etalase">← Etalase</a>}
 {info==='tentang'?<AboutContent description={data.description} disclosure={data.disclosure}/>:info==='syarat-penggunaan'?<TermsContent/>:info==='kontak'?<ContactContent/>:info==='kebijakan-privasi'?<><h1>Kebijakan privasi</h1><p>Pratinjau ini membaca data katalog publik dan menyimpan pilihan tema serta favorit pada browser. Foto dimuat melalui Supabase. Tautan produk mengarah ke marketplace. Tidak ada pencatatan klik atau kunjungan oleh aplikasi pada pratinjau ini.</p></>:inner?(loading?<p role="status">Memuat katalog…</p>:data.failed?<p role="alert">Katalog gagal dimuat.</p>:p?<ProductDetails p={p} related={relatedProducts(p.id,data.products,data.looks)}/>:l?<LookDetail look={l} products={lookProducts(l,data.products)}/>:<h1>Halaman tidak ditemukan</h1>):<>
 {loading?<section className="wrap catalog catalog-editorial" aria-busy="true"><div className="catalog-heading"><h1>Etalase</h1></div><p role="status">Memuat etalase…</p><div className="product-grid" aria-hidden="true">{[0,1,2,3].map(item=><div key={item} className="catalog-skeleton"/>)}</div></section>:<Catalog home products={data.products} categories={data.categories} looks={data.looks} failed={data.failed}/>}
 </>}
 </main><StoreFooter/></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
