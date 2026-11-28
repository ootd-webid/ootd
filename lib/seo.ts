import type {Metadata} from 'next';
import type {Product} from './catalog';
export const SITE='https://ootd.web.id';
export const DEFAULT_DESCRIPTION='Kurasi fashion pilihan dari berbagai toko online.';
export function pageMeta(path:string,title:string,description:string,image='/social-card'):Metadata{
  const desc=description.trim().replace(/\s+/g,' ').slice(0,160)||DEFAULT_DESCRIPTION;
  const url=SITE+path;
  const imageUrl=image.startsWith('/')?SITE+image:image;
  return {title,description:desc,alternates:{canonical:url},openGraph:{type:'website',locale:'id_ID',siteName:'OOTD',url,title,description:desc,images:[{url:imageUrl,alt:title}]},twitter:{card:'summary_large_image',title,description:desc,images:[imageUrl]}};
}
export function productImage(p:Product){return p.product_images[0]?'/foto/'+p.product_images[0].id:'/social-card';}
export function productData(p:Product){
  return {'@context':'https://schema.org','@type':'Product',name:p.name,description:p.note||DEFAULT_DESCRIPTION,url:SITE+'/produk/'+p.slug,sku:p.id,...(p.product_images.length?{image:p.product_images.map(i=>SITE+'/foto/'+i.id)}:{})};
}
export function breadcrumbData(items:{name:string;path:string}[]){
  return {'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{name:'Beranda',path:'/'},...items].map((i,index)=>({'@type':'ListItem',position:index+1,name:i.name,item:SITE+i.path}))};
}
export function safeJsonLd(value:unknown){return JSON.stringify(value).replace(/</g,'\\u003c');}
