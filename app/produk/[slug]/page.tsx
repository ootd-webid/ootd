import {notFound} from 'next/navigation';
import {relatedProducts} from '../../../lib/catalog-ui';
import {getCatalog} from '../../../lib/catalog';
import {ProductDetails} from '../../../components/shopping';
import {PublicPage} from '../../../components/public-page';
type Props={params:Promise<{slug:string}>};
export async function generateMetadata({params}:Props){const {slug}=await params;const p=(await getCatalog()).products.find(p=>p.slug===slug);return {title:p?.name,description:p?.note,alternates:{canonical:'/produk/'+slug}};}
export default async function Page({params}:Props){const {slug}=await params;const {products,looks,failed}=await getCatalog();if(failed)throw Error('Katalog gagal dimuat.');const p=products.find(p=>p.slug===slug);if(!p)notFound();
 return <PublicPage><ProductDetails p={p} related={relatedProducts(p.id,products,looks)}/></PublicPage>;}
