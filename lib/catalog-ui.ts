import {isAudience} from '../supabase/functions/ootd-caption/audience';
import type {Product,Look} from './catalog-types';

export function readCatalogFilters(params:URLSearchParams,slugs:string[]){
  const requested=params.get('kategori')??'';
  const category=['gamis','abaya'].includes(requested)&&slugs.includes('busana-muslim')?'busana-muslim':requested;
  const order=params.get('urut')??'baru';
  const quick=params.get('cepat')??'';
  return {
    q:(params.get('q')??'').slice(0,160),
    segmen:isAudience(params.get('segmen'))&&params.get('segmen')!=='unknown'?params.get('segmen')!:'' ,
    kategori:category==='tersimpan'||slugs.includes(category)?category:'',
    urut:['baru','rendah','tinggi'].includes(order)?order:'baru',
    cepat:['hemat','minggu'].includes(quick)?quick:'',
  };
}

export function relatedProducts(id:string,products:Product[],looks:Look[]){
  const ids=new Set(looks.filter(l=>l.outfit_set_items.some(i=>i.product_id===id)).flatMap(l=>l.outfit_set_items.map(i=>i.product_id)));
  ids.delete(id);
  return products.filter(p=>ids.has(p.id));
}

export type TabletColumns=2|3|4;
export const tabletColumnsKey='ootd-tablet-columns-v1';
export function readTabletColumns(value:unknown):TabletColumns{return value==='3'?3:value==='4'?4:2;}
export function nextTabletColumns(value:TabletColumns):TabletColumns{return value===2?3:value===3?4:2;}
