'use client';
import {BrandIcon} from './brand-icon';
import type {Product} from '../lib/catalog-types';
import {CatalogImage} from './catalog-image';
import {photoAlt} from '../lib/seo-content';
export function currency(value:number){return 'Rp'+value.toLocaleString('id-ID');}
export function Bookmark({active=false}:{active?:boolean}){return <BrandIcon name="heart" active={active} size={20}/>;}
export function Photo({p,index=0,small=false,priority=false,lazy=small,sizes,smooth=false,preview=false}:{p:Product;index?:number;small?:boolean;priority?:boolean;lazy?:boolean;sizes?:string;smooth?:boolean;preview?:boolean}){
  const image=p.product_images[index];
  const path=image?'/foto/'+image.id+(small?'?size=small':''):'';
  return <CatalogImage path={path} alt={photoAlt(p,image?.alt,index)} priority={priority} lazy={lazy} sizes={sizes} smooth={smooth} preview={preview}/>;
}
