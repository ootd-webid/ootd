'use client';
import type {Product} from '../lib/catalog-types';
import {CatalogImage} from './catalog-image';
import {photoAlt} from '../lib/seo-content';
export function currency(value:number){return 'Rp'+value.toLocaleString('id-ID');}
export function Bookmark({active=false}:{active?:boolean}){return <svg viewBox="0 0 24 24" width="20" height="20" fill={active?'currentColor':'none'} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1Z"/></svg>;}
export function Photo({p,index=0,small=false,priority=false,lazy=small,sizes}:{p:Product;index?:number;small?:boolean;priority?:boolean;lazy?:boolean;sizes?:string}){
  const image=p.product_images[index];
  const path=image?'/foto/'+image.id+(small?'?size=small':''):'';
  return <CatalogImage path={path} alt={photoAlt(p,image?.alt,index)} priority={priority} lazy={lazy} sizes={sizes}/>;
}
