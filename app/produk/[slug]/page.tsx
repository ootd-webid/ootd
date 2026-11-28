import {notFound} from 'next/navigation';
import {getCatalog} from '../../../lib/catalog';
import {ProductDetails} from '../../../components/shopping';
import {PublicPage} from '../../../components/public-page';
type Props={params:Promise<{slug:string}>};
export async function generateMetadata({params}:Props){const {slug}=await params;const p=(await getCatalog()).products.find(p=>p.slug===slug);return {title:p?.name,description:p?.note,alternates:{canonical:'/produk/'+slug}};}
export default async function Page({params}:Props){const {slug}=await params;const {products,looks,failed}=await getCatalog();if(failed)throw Error('Katalog gagal dimuat.');const p=products.find(p=>p.slug===slug);if(!p)notFound();
 const related=products.filter(other=>other.id!==p.id&&looks.some(l=>l.outfit_set_items.some(i=>i.product_id===p.id)&&l.outfit_set_items.some(i=>i.product_id===other.id)));
 return <PublicPage><ProductDetails p={p}/>{related.length>0&&<section><h2>Cocok dipadukan dengan</h2>{related.map(item=><p key={item.id}><a href={'/produk/'+item.slug}>{item.name}</a></p>)}</section>}</PublicPage>;}
