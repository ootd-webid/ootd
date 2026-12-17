import type {Product} from './catalog-types';
import {matchesAudience,isAudience} from '../supabase/functions/ootd-caption/audience';
export const fashionPalettes={netral:['hitam','black','putih','white','abu','abu abu','grey','gray','krem','cream','ivory','beige'],bumi:['cokelat','coklat','brown','tan','khaki','olive','zaitun','terracotta'],lembut:['pastel','lavender','lilac','dusty pink','baby blue','mint','sage']} as const;
export type FashionPalette=keyof typeof fashionPalettes;
export const paletteLabels:Record<FashionPalette,string>={netral:'Warna netral',bumi:'Earth tones',lembut:'Warna lembut'};
export function finderSize(value:string){
 const label=value.trim().replace(/\s+/g,' ');
 if(/^all\s*size$/i.test(label))return 'All Size';
 return /^(?:X{0,4}[SL]|M|[2-6]XL)$/i.test(label)?label.toUpperCase():label;
}
export type FinderPreferences={audience:string;category:string;budget:string;color:string;size?:string;palette?:FashionPalette|''};
const normalizeColor=(s:string)=>s.trim().toLocaleLowerCase('id').replace(/[-_]+/g,' ').replace(/\s+/g,' ');
export function matchesPalette(p:Pick<Product,'colors'>,palette:FashionPalette){
 const allowed:readonly string[]=fashionPalettes[palette]??[];
 return (p.colors??[]).some(c=>allowed.includes(normalizeColor(c)));
}
export const emptyFinder:FinderPreferences={audience:'',category:'',budget:'',color:''};
export function parseFinderBudget(value:string):number|null|undefined{
 if(!value.trim())return null;
 if(!/^\d{1,9}$/.test(value.trim()))return undefined;
 const n=Number(value);
 return Number.isSafeInteger(n)&&n>0?n:undefined;
}
export function findFashion<T extends Product>(products:T[],prefs:FinderPreferences):T[]{
 const budget=parseFinderBudget(prefs.budget);
 if(budget===undefined||(prefs.audience&&(!isAudience(prefs.audience)||prefs.audience==='unknown')))return [];
 const color=normalizeColor(prefs.color);
 return products.filter(p=>p.status==='active'&&Number.isFinite(p.price)&&p.price>0&&
  matchesAudience(p.audience,prefs.audience)&&(!prefs.category||p.category_id===prefs.category)&&
  (!prefs.size||p.sizes?.some(size=>finderSize(size)===finderSize(prefs.size??"")))&&(budget===null||p.price<=budget)&&(!color||(p.colors??[]).some(c=>normalizeColor(c)===color))&&(!prefs.palette||matchesPalette(p,prefs.palette)))
  .sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||a.id.localeCompare(b.id));
}
