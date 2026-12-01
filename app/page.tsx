import {pageMeta} from '../lib/seo';
import { StoreFooter, StoreHeader } from '../components/storefront';
import { getStorefront } from '../lib/storefront';

import {Catalog} from '../components/shopping';
import {getCatalog} from '../lib/catalog';
export const revalidate = 300;
export async function generateMetadata(){const store=await getStorefront();return {...pageMeta('/','OOTD – Fashion Recommendation',store.description),title:{absolute:'OOTD – Fashion Recommendation'}};}
export default async function Page() {
  const [data,catalog] = await Promise.all([getStorefront(),getCatalog()]);
  return <><StoreHeader home/><main id="main-content">
    <Catalog home heroTitle={data.title} heroDescription={data.description} categories={data.categories} products={catalog.products} looks={catalog.looks} failed={data.failed||catalog.failed}/>
    
  </main><StoreFooter/></>;
}
