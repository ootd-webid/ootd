import {pageMeta,breadcrumbData} from '../../../lib/seo';
import {JsonLd} from '../../../components/json-ld';
import {lookCover,lookProducts} from '../../../lib/catalog-integrity';
import {notFound} from 'next/navigation';
import {getCatalog} from '../../../lib/catalog';
import {PublicPage} from '../../../components/public-page';
import {LookDetail} from '../../../components/looks';
export async function generateMetadata({params}:{params:Promise<{slug:string}>}){const {slug}=await params;const {looks,products}=await getCatalog();const l=looks.find(i=>i.slug===slug);if(!l)return {title:'Outfit tidak ditemukan',robots:{index:false}};return pageMeta('/outfit/'+l.slug,l.title,l.description,lookCover(l,products)??undefined);}
export default async function Page({params}:{params:Promise<{slug:string}>}){const {slug}=await params;const {looks,products,failed}=await getCatalog();if(failed)throw Error('Koleksi gagal dimuat.');const look=looks.find(l=>l.slug===slug);if(!look)notFound();const items=lookProducts(look,products);return <PublicPage><JsonLd data={breadcrumbData([{name:look.title,path:'/outfit/'+look.slug}])}/><LookDetail look={look} products={items}/></PublicPage>;}
