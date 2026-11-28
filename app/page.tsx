import {pageMeta} from '../lib/seo';
import { Hero, StoreFooter, StoreHeader } from '../components/storefront';
import { getStorefront } from '../lib/storefront';

import {Catalog} from '../components/shopping';
import {getCatalog} from '../lib/catalog';
import {LookCards} from '../components/looks';
export const revalidate = 300;
export async function generateMetadata(){const store=await getStorefront();return {...pageMeta('/','OOTD – Fashion Recommendation',store.description),title:{absolute:'OOTD – Fashion Recommendation'}};}
export default async function Page() {
  const [data,catalog] = await Promise.all([getStorefront(),getCatalog()]);
  return <><StoreHeader/><main id="main-content">
    <Hero title={data.title} description={data.description}/>
    <Catalog categories={data.categories} products={catalog.products} looks={catalog.looks} failed={data.failed||catalog.failed}/>
    <section id="looks" className="looks"><div className="wrap"><h2>Outfit set pilihan minggu ini</h2><LookCards looks={catalog.looks} products={catalog.products} failed={catalog.failed}/></div></section>
  </main><StoreFooter disclosure={data.disclosure}/></>;
}
