import type {Product} from './catalog-types';
import {usable} from './outfit-builder';
export const swipeKey='ootd-style-swipe-v1';
export type SwipePrefs={liked:string[];skipped:string[]};
export const emptySwipe=():SwipePrefs=>({liked:[],skipped:[]});
const clean=(v:unknown):string[]=>Array.isArray(v)?[...new Set(v.filter((x):x is string=>typeof x==='string'&&x.length>0&&x.length<=128))].slice(-100):[];
export function parseSwipe(v:unknown):SwipePrefs{const x=v&&typeof v==='object'?v as Record<string,unknown>:{};const liked=clean(x.liked);return {liked,skipped:clean(x.skipped).filter(id=>!liked.includes(id))};}
export function readSwipe(){try{return parseSwipe(JSON.parse(localStorage.getItem(swipeKey)??'null'));}catch{return emptySwipe();}}
export function writeSwipe(v:SwipePrefs|null){try{if(v===null)localStorage.removeItem(swipeKey);else localStorage.setItem(swipeKey,JSON.stringify(parseSwipe(v)));return true;}catch{return false;}}
export function swipeChoice(v:SwipePrefs,id:string,like:boolean){return parseSwipe({liked:[...v.liked.filter(x=>x!==id),...(like?[id]:[])],skipped:[...v.skipped.filter(x=>x!==id),...(!like?[id]:[])]});}
export function swipeDeck(products:Product[],v:SwipePrefs){const seen=new Set([...v.liked,...v.skipped]),liked=new Set(v.liked),refs=products.filter(p=>liked.has(p.id)&&usable(p));
 const score=(p:Product)=>refs.reduce((n,r)=>n+Number(r.category_id===p.category_id)*2+Number(r.audience===p.audience)+Number((p.colors??[]).some(c=>(r.colors??[]).includes(c))),0);
 return products.filter(p=>usable(p)&&!seen.has(p.id)).sort((a,b)=>score(b)-score(a)||(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||a.id.localeCompare(b.id));}
