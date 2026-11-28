import { CatalogFoundation, Hero, StoreFooter, StoreHeader } from '../components/storefront';
import { getStorefront } from '../lib/storefront';

export const revalidate = 300;
export const metadata = { alternates: { canonical: '/' } };
export default async function Page() {
  const data = await getStorefront();
  return <><StoreHeader/><main id="main-content">
    <Hero title={data.title} description={data.description}/>
    <CatalogFoundation categories={data.categories} failed={data.failed}/>
    <section id="looks" className="looks"><div className="wrap"><h2>Outfit set pilihan minggu ini</h2><p>Belum ada set.</p></div></section>
  </main><StoreFooter disclosure={data.disclosure}/></>;
}
