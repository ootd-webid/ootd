import {notFound} from 'next/navigation';
import {getCatalog} from '../../../lib/catalog';
import {getStorefront} from '../../../lib/storefront';
import {PublicPage} from '../../../components/public-page';
import {Catalog} from '../../../components/shopping';
export default async function Page({params}:{params:Promise<{slug:string}>}){const {slug}=await params;const [store,catalog]=await Promise.all([getStorefront(),getCatalog()]);if(store.failed)throw Error('Kategori gagal dimuat.');const cat=store.categories.find(c=>c.slug===slug);if(!cat)notFound();return <PublicPage><h1>{cat.name}</h1><Catalog products={catalog.products.filter(p=>p.category_id===cat.id)} categories={[cat]} looks={catalog.looks} allProducts={catalog.products} failed={catalog.failed}/></PublicPage>;}
