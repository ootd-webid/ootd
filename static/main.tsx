import {createRoot} from 'react-dom/client';
import {useEffect,useState} from 'react';
import {StoreHeader,StoreFooter,Hero} from '../components/storefront';
import {Catalog,ProductDetails} from '../components/shopping';
import {LookCards,LookDetail} from '../components/looks';
import {lookProducts} from '../lib/catalog-integrity';
import {relatedProducts} from '../lib/catalog-ui';
import {emptyCatalog,loadCatalog} from './catalog';
import '../app/styles/tokens.css';
import '../app/styles/base.css';
import '../app/styles/storefront.css';
import './preview.css';
function App(){
 const [data,setData]=useState(emptyCatalog),[loading,setLoading]=useState(true);
 useEffect(()=>{let active=true;loadCatalog().then(v=>{if(active)setData(v);}).catch(()=>{if(active)setData({...emptyCatalog,failed:true});}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
 const q=new URLSearchParams(location.search),slug=q.get('produk'),outfit=q.get('outfit'),info=q.get('halaman');
 const p=data.products.find(p=>p.slug===slug),l=data.looks.find(l=>l.slug===outfit);
 const inner=!!(slug||outfit||info);
 return <><StoreHeader/><div className="wrap preview-notice" role="status">Pratinjau katalog · Statistik klik dan kunjungan belum aktif.</div><main id="main-content" className={inner?'wrap inner-page':undefined}>
 {inner&&<a className="back" href="/#etalase">← Etalase</a>}
 {info==='tentang'?<><h1>Tentang OOTD</h1><p>{data.description}</p></>:info==='kebijakan-privasi'?<><h1>Kebijakan privasi</h1><p>Pratinjau ini membaca data katalog publik dan menyimpan pilihan tema serta favorit pada browser. Foto dimuat melalui Supabase. Tautan produk mengarah ke marketplace. Tidak ada pencatatan klik atau kunjungan oleh aplikasi pada pratinjau ini.</p></>:inner?(loading?<p role="status">Memuat katalog…</p>:data.failed?<p role="alert">Katalog gagal dimuat.</p>:p?<ProductDetails p={p} related={relatedProducts(p.id,data.products,data.looks)}/>:l?<LookDetail look={l} products={lookProducts(l,data.products)}/>:<h1>Halaman tidak ditemukan</h1>):<>
 <Hero title={data.title} description={data.description}/>{loading?<p className="wrap" role="status">Memuat etalase…</p>:<Catalog products={data.products} categories={data.categories} looks={data.looks} failed={data.failed}/>}
 <section id="looks" className="looks"><div className="wrap"><h2>Outfit set pilihan minggu ini</h2><LookCards looks={data.looks} products={data.products} failed={data.failed}/></div></section></>}
 </main><StoreFooter disclosure={data.disclosure}/></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
