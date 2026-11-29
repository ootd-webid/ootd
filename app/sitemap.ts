import {getStorefront} from '../lib/storefront';
import {getCatalog} from '../lib/catalog';
export const revalidate=300;
export default async function sitemap(){const [store,catalog]=await Promise.all([getStorefront(),getCatalog()]);return ['/','/tentang','/kebijakan-privasi','/syarat-penggunaan','/kontak',...store.categories.map(c=>'/kategori/'+c.slug),...catalog.products.map(p=>'/produk/'+p.slug),...catalog.looks.map(l=>'/outfit/'+l.slug)].map(path=>({url:'https://ootd.web.id'+path}));}
