import {productHref} from './site-paths';
export function shareProduct(slug:string){const url=new URL(productHref(slug),'https://ootd.web.id');url.searchParams.set('src','wa');return url.toString();}
