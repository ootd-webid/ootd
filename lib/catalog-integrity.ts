import type {Look,Product} from './catalog-types';
import {customCoverId} from './outfit-cover';
export function visibleLooks(looks:Look[],products:Product[]){
  const ids=new Set(products.map(p=>p.id));
  return looks.flatMap(look=>{
    const items=look.outfit_set_items.filter(i=>ids.has(i.product_id)).sort((a,b)=>a.position-b.position);
    return items.length>=2?[{...look,outfit_set_items:items}]:[];
  });
}
export function lookProducts(look:Look,products:Product[]){
  const byId=new Map(products.map(p=>[p.id,p]));
  return [...look.outfit_set_items].sort((a,b)=>a.position-b.position).flatMap(i=>{const p=byId.get(i.product_id);return p?[p]:[];});
}
export function lookCover(look:Look,products:Product[]){
  const items=lookProducts(look,products);
  const stored=look.cover_url;
  if(customCoverId(stored))return stored;
  if(stored&&items.some(p=>p.product_images.some(i=>stored==='/foto/'+i.id)))return stored;
  const first=items.find(p=>p.product_images.length)?.product_images[0];
  return first?'/foto/'+first.id:null;
}
export function coverMatches(look:Look,products:Product[]){
  return lookCover(look,products)===look.cover_url;
}

// A promoted purchasable look must contain every original item, each active and unique.
export function purchasableLooks(looks:Look[],products:Product[]){
 const active=new Set(products.filter(p=>p.status==='active').map(p=>p.id));
 return looks.filter(l=>{const ids=l.outfit_set_items.map(i=>i.product_id);return ids.length>=2&&new Set(ids).size===ids.length&&ids.every(id=>active.has(id));});
}

// Hotspots only belong to the original matching cover and a visible unique item.
export function lookHotspots(look:Look,products:Product[]){
 if(!look.cover_url||!coverMatches(look,products))return [];
 const visible=new Map(products.map(p=>[p.id,p]));
 const seen=new Set<string>();
 return look.outfit_set_items.flatMap(item=>{
  const p=visible.get(item.product_id),x=item.hotspot_x,y=item.hotspot_y;
  if(!p||seen.has(item.product_id)||typeof x!=='number'||typeof y!=='number'||!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>100||y<0||y>100)return [];
  seen.add(item.product_id);
  return [{product:p,x,y}];
 });
}
