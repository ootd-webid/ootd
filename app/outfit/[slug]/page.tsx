import {notFound} from 'next/navigation';
import {getCatalog} from '../../../lib/catalog';
import {PublicPage} from '../../../components/public-page';
import {LookDetail} from '../../../components/looks';
export default async function Page({params}:{params:Promise<{slug:string}>}){const {slug}=await params;const {looks,products,failed}=await getCatalog();if(failed)throw Error('Koleksi gagal dimuat.');const look=looks.find(l=>l.slug===slug);if(!look)notFound();const items=look.outfit_set_items.sort((a,b)=>a.position-b.position).flatMap(i=>products.filter(p=>p.id===i.product_id));return <PublicPage><LookDetail look={look} products={items}/></PublicPage>;}
