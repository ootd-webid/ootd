import {pageMeta,breadcrumbData} from '../../../lib/seo';
import {JsonLd} from '../../../components/json-ld';
import {customCoverId} from '../../../lib/outfit-cover';
import {notFound} from 'next/navigation';
import {getCatalog} from '../../../lib/catalog';
import {PublicPage} from '../../../components/public-page';
import {LookDetail} from '../../../components/looks';
export async function generateMetadata({params}:{params:Promise<{slug:string}>}){const {slug}=await params;const {looks,products}=await getCatalog();const l=looks.find(i=>i.slug===slug);if(!l)return {title:'Outfit tidak ditemukan',robots:{index:false}};const stored=l.cover_url;const cover=stored&&(customCoverId(stored)||/^\/foto\/[\da-f-]+$/i.test(stored))?stored:undefined;const id=products.find(p=>l.outfit_set_items.some(i=>i.product_id===p.id))?.product_images[0]?.id;return pageMeta('/outfit/'+l.slug,l.title,l.description,cover||(id?'/foto/'+id:undefined));}
export default async function Page({params}:{params:Promise<{slug:string}>}){const {slug}=await params;const {looks,products,failed}=await getCatalog();if(failed)throw Error('Koleksi gagal dimuat.');const look=looks.find(l=>l.slug===slug);if(!look)notFound();const items=look.outfit_set_items.sort((a,b)=>a.position-b.position).flatMap(i=>products.filter(p=>p.id===i.product_id));return <PublicPage><JsonLd data={breadcrumbData([{name:look.title,path:'/outfit/'+look.slug}])}/><LookDetail look={look} products={items}/></PublicPage>;}
