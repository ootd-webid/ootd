import type {Product,Look} from './catalog-types';
import {isAudience} from '../supabase/functions/ootd-caption/audience';
import {validSlug} from './seo-content';
import {colorFamilies,matchesPhotoColor,type ColorFamily} from './photo-color-discovery';
type Item=Omit<Product,'popularity'>;
// Curated pairings are preferred; otherwise only compatible same-category candidates.
// Never infer sales or stock from selected reviews; active is the catalogue's own status.
export function rankRelated<T extends Item>(current:Item,products:T[],looks:Look[]=[],limit=6):T[]{
 const curated=new Set(looks.filter(l=>l.outfit_set_items.some(i=>i.product_id===current.id)).flatMap(l=>l.outfit_set_items.map(i=>i.product_id)));
 const a=isAudience(current.audience)?current.audience:'unknown';
 const seen=new Set<string>();
 const candidates=products.filter(p=>{
  if(p.id===current.id||seen.has(p.id)||p.status!=='active'||!validSlug(p.slug))return false;
  const b=isAudience(p.audience)?p.audience:'unknown';
  const compatible=a===b||a==='unknown'||b==='unknown'||(a!=='kids'&&b!=='kids'&&(a==='unisex'||b==='unisex'));
  if(!curated.has(p.id)&&!(p.category_id===current.category_id&&compatible))return false;
  seen.add(p.id);return true;
 });
 const families=(Object.keys(colorFamilies) as ColorFamily[]).filter(f=>matchesPhotoColor(current.colors??[],f));
 // Prefer real catalog color overlap, without guessing a style from photos.
 // Curated pairing, category and audience remain stronger than color.
 const score=(p:Item)=>Number(curated.has(p.id))*100+Number(p.category_id===current.category_id)*20+Number(a!=='unknown'&&p.audience===a)*8+Number((p.product_images??[]).length>0)*4+(families.some(f=>matchesPhotoColor(p.colors??[],f))?3:0);
 return candidates.map(p=>({p,score:score(p)})).sort((x,y)=>y.score-x.score||(Date.parse(y.p.created_at)||0)-(Date.parse(x.p.created_at)||0)||x.p.id.localeCompare(y.p.id)).slice(0,Math.max(0,Math.min(6,limit))).map(x=>x.p);
}
