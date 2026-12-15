import type {Product} from './catalog-types';
import {matchesPhotoColor,recordedColorPhotoIndex,type ColorFamily} from './photo-color-discovery';
import {findFashion,type FinderPreferences} from './fashion-finder';
import {discoveryRank} from './local-discovery';
import {validSlug} from './seo-content';
export function colorMatches(products:Product[],family:ColorFamily,prefs:FinderPreferences,saved:readonly string[]=[]){
 const ranked=discoveryRank(findFashion(products,prefs).filter(p=>validSlug(p.slug)&&Number.isSafeInteger(p.price)&&matchesPhotoColor(p.colors??[],family)),products,saved);
 const evidence=new Map(ranked.map(p=>[p.id,recordedColorPhotoIndex(p.colors??[],p.product_images??[],family)!==null?2:p.product_images?.length?1:0]));
 return ranked.sort((a,b)=>evidence.get(b.id)!-evidence.get(a.id)!).slice(0,12);
}
