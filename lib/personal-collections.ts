export const collectionKey='ootd-collections-v1';
export const collectionEvent='ootd-collections-changed';
export type Collection={id:string;name:string;productIds:string[]};
const maxCollections=12,maxItems=100;
export function collectionName(value:unknown){return typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,'').trim().replace(/\s+/g,' ').slice(0,48):'';}
export function parseCollections(value:unknown):Collection[]{
 if(!Array.isArray(value))return [];
 const result:Collection[]=[],ids=new Set<string>(),names=new Set<string>();
 for(const row of value.slice(0,maxCollections)){
  if(!row||typeof row.id!=='string'||!/^[-a-zA-Z0-9]{1,64}$/.test(row.id)||ids.has(row.id))continue;
  const name=collectionName(row.name),key=name.toLocaleLowerCase('id');
  if(!name||names.has(key))continue;
  ids.add(row.id);names.add(key);
  const productIds=Array.isArray(row.productIds)?[...new Set<string>(row.productIds.slice(0,maxItems).filter((id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=128))]:[];
  result.push({id:row.id,name,productIds});
 }
 return result;
}
export function readCollections():Collection[]{try{return parseCollections(JSON.parse(localStorage.getItem(collectionKey)||'[]'));}catch{return [];}}
export function saveCollections(value:Collection[]):boolean{
 try{localStorage.setItem(collectionKey,JSON.stringify(parseCollections(value)));window.dispatchEvent(new Event(collectionEvent));return true;}catch{return false;}
}
export function addCollection(rows:Collection[],name:string,id:string):Collection[]|null{
 const clean=parseCollections(rows),label=collectionName(name);
 if(!label||clean.length>=maxCollections||clean.some(r=>r.id===id||r.name.toLocaleLowerCase('id')===label.toLocaleLowerCase('id'))||!/^[-a-zA-Z0-9]{1,64}$/.test(id))return null;
 return [...clean,{id,name:label,productIds:[]}];
}
export function toggleCollectionProduct(rows:Collection[],collectionId:string,productId:string):Collection[]|null{
 const clean=parseCollections(rows),item=clean.find(c=>c.id===collectionId);
 if(!item||!productId||productId.length>128||(!item.productIds.includes(productId)&&item.productIds.length>=maxItems))return null;
 return clean.map(c=>c.id!==collectionId?c:{...c,productIds:c.productIds.includes(productId)?c.productIds.filter(id=>id!==productId):[...c.productIds,productId]});
}
