import {fallbackCategory,categoryTaxonomy} from '../supabase/functions/ootd-caption/categories';
import {fallbackAudience} from '../supabase/functions/ootd-caption/audience';
export function localClassification(name:string,note:string){const slug=fallbackCategory(name,note);return {slug,label:categoryTaxonomy.find(([id])=>id===slug)![1],audience:fallbackAudience(name,note,slug)};}
export function requireVersion(version:unknown):string{if(typeof version!=='string'||!version||!Number.isFinite(Date.parse(version)))throw Error('Versi produk belum tersedia. Muat ulang sebelum mengubah produk.');return version;}
