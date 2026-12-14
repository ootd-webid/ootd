import type {Product} from './catalog-types';
import {matchesPhotoColor,type ColorFamily} from './photo-color-discovery';
import {findFashion,type FinderPreferences} from './fashion-finder';
import {discoveryRank} from './local-discovery';
import {validSlug} from './seo-content';
export function colorMatches(products:Product[],family:ColorFamily,prefs:FinderPreferences,saved:readonly string[]=[]){
 return discoveryRank(findFashion(products,prefs).filter(p=>validSlug(p.slug)&&Number.isSafeInteger(p.price)&&matchesPhotoColor(p.colors??[],family)),products,saved).slice(0,12);
}
