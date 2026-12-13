import type {Product} from './catalog-types';
import {matchesAudience,isAudience} from '../supabase/functions/ootd-caption/audience';
export type FinderPreferences={audience:string;category:string;budget:string;color:string};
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
 const color=prefs.color.trim().toLocaleLowerCase('id');
 return products.filter(p=>p.status==='active'&&Number.isFinite(p.price)&&p.price>0&&
  matchesAudience(p.audience,prefs.audience)&&(!prefs.category||p.category_id===prefs.category)&&
  (budget===null||p.price<=budget)&&(!color||(p.colors??[]).some(c=>c.trim().toLocaleLowerCase('id')===color)))
  .sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||a.id.localeCompare(b.id));
}
