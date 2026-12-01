import {isAudience} from '../supabase/functions/ootd-caption/audience';
import type {Product,Look} from './catalog-types';

export function readCatalogFilters(params:URLSearchParams,slugs:string[]){
  const requested=params.get('kategori')??'';
  const category=['gamis','abaya'].includes(requested)&&slugs.includes('busana-muslim')?'busana-muslim':requested;
  const order=params.get('urut')??'laris';
  const quick=params.get('cepat')??'';
  return {
    q:(params.get('q')??'').slice(0,160),
    segmen:isAudience(params.get('segmen'))&&params.get('segmen')!=='unknown'?params.get('segmen')!:'' ,
    kategori:category==='tersimpan'||slugs.includes(category)?category:'',
    urut:['laris','baru','rendah','tinggi'].includes(order)?order:'laris',
    cepat:['hemat','minggu','laris'].includes(quick)?quick:'',
  };
}

export function relatedProducts(id:string,products:Product[],looks:Look[]){
  const ids=new Set(looks.filter(l=>l.outfit_set_items.some(i=>i.product_id===id)).flatMap(l=>l.outfit_set_items.map(i=>i.product_id)));
  ids.delete(id);
  return products.filter(p=>ids.has(p.id));
}
