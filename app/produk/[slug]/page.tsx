import {pageMeta,productImage,productData,breadcrumbData} from '../../../lib/seo';
import {JsonLd} from '../../../components/json-ld';
import {notFound} from 'next/navigation';
import {relatedProducts} from '../../../lib/catalog-ui';
import {getCatalog} from '../../../lib/catalog';
import {ProductDetails} from '../../../components/shopping';
import {PublicPage} from '../../../components/public-page';
type Props={params:Promise<{slug:string}>};
export async function generateMetadata({params}:Props){const {slug}=await params;const p=(await getCatalog()).products.find(p=>p.slug===slug);if(!p)return {title:'Produk tidak ditemukan',robots:{index:false}};return pageMeta('/produk/'+p.slug,p.name,p.note,productImage(p));}
export default async function Page({params}:Props){const {slug}=await params;const {products,looks,failed}=await getCatalog();if(failed)throw Error('Katalog gagal dimuat.');const p=products.find(p=>p.slug===slug);if(!p)notFound();
 return <PublicPage><JsonLd data={productData(p)}/><JsonLd data={breadcrumbData([{name:p.name,path:'/produk/'+p.slug}])}/><ProductDetails p={p} related={relatedProducts(p.id,products,looks)}/></PublicPage>;}
