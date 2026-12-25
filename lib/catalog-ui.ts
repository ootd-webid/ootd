import {isAudience} from '../supabase/functions/ootd-caption/audience';
import type {Product,Look} from './catalog-types';
import {rankRelated} from './recommendations';

export const catalogQueryLimit=160;
export function readCatalogQuery(params:URLSearchParams){
 return (params.get('q')??'').slice(0,catalogQueryLimit);
}

export function readCatalogFilters(params:URLSearchParams,slugs:string[]){
  const requested=params.get('kategori')??'';
  const category=['gamis','abaya'].includes(requested)&&slugs.includes('busana-muslim')?'busana-muslim':requested;
  const order=params.get('urut')??'baru';
  const quick=params.get('cepat')??'';
  return {
    q:readCatalogQuery(params),
    segmen:isAudience(params.get('segmen'))&&params.get('segmen')!=='unknown'?params.get('segmen')!:'' ,
    kategori:category==='tersimpan'||slugs.includes(category)?category:'',
    urut:['baru','rendah','tinggi','untukmu'].includes(order)?order:'baru',
    cepat:['hemat','minggu','hemat100','hemat300'].includes(quick)?quick:'',
  };
}

export function relatedProducts(id:string,products:Product[],looks:Look[]){
  const current=products.find(p=>p.id===id);
  return current?rankRelated(current,products,looks):[];
}

export type TabletColumns=2|3|4;
export const tabletColumnsKey='ootd-tablet-columns-v1';
export function readTabletColumns(value:unknown):TabletColumns{return value==='3'?3:value==='4'?4:2;}
export function nextTabletColumns(value:TabletColumns):TabletColumns{return value===2?3:value===3?4:2;}

/** Wrap through photos only, excluding videos. */
export function stepPhotoIndex(index:number,count:number,direction:-1|1):number{return count>0?(Math.max(0,Math.min(count-1,index))+direction+count)%count:0;}

export const catalogPageSize=100;
export const catalogBatchSize=25;
export function readCatalogPage(params:URLSearchParams){
 const raw=params.get('page')??'1';
 const n=/^[1-9]\d{0,6}$/.test(raw)?Number(raw):1;return n;
}
export function catalogPageWindow(count:number,requested:number,limit:number,partial=false){
 const totalPages=Math.max(1,Math.ceil(count/catalogPageSize));
 const page=partial?Math.max(1,requested):Math.min(totalPages,Math.max(1,requested));
 const offset=(page-1)*catalogPageSize;
 return {page,totalPages,offset,end:Math.min(count,offset+Math.min(catalogPageSize,limit))};
}
