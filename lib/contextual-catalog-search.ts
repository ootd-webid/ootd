import type {Product} from './catalog-types';
import {productDetailParagraphs} from './seo-content';

// Only interchangeable search words, never invented material, quality or occasion claims.
const aliases=[
 ['hijab','jilbab','kerudung'],
 ['kondangan','pernikahan','wedding'],
 ['kuliah','kampus'],
 ['kerja','kantor','office'],
 ['hangout','santai'],
 ['pashmina','pasmina'],
 ['peci','kopiah','songkok'],
 ['celana','pants'],
 ['sepatu','shoes'],
 ['sandal','sendal'],
 ['pria','lelaki','cowok','men'],
 ['wanita','perempuan','cewek','women'],
 ['anak','kids'],
 ['hitam','black'],
 ['putih','white'],
 ['biru','blue'],
 ['merah','red'],
 ['hijau','green'],
 ['abu','grey','gray'],
 ['cokelat','coklat','brown'],
] as const;
const equivalents=new Map<string,readonly string[]>(aliases.flatMap<readonly [string,readonly string[]]>(group=>group.map(word=>[word,group] as const)));
const words=(s:string)=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase('id').match(/[\p{L}\p{N}]+/gu)??[];
const filler=new Set(['cari','carikan','mencari','produk','yang','untuk','dengan','ukuran','warna','aku','saya','mau','ingin','butuh','pakai','buat','dong','nih']);
const budgetPattern=/\b(maks(?:imal|imum)?\.?|di\s*bawah|kurang dari|hingga|sampai|budget|anggaran)\s*(?:rp\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,9}(?:[.,]\d{1,2})?)\s*(ribu|rb|k|juta|jt)?(?=\s|$|[,;.!?](?!\d))/gi;
export type LocalCatalogQuery={terms:string[];budget:number|null;invalid:boolean};
export function parseLocalCatalogQuery(value:string):LocalCatalogQuery{
 let budget:number|null=null,invalid=false;
 const text=value.slice(0,160).replace(budgetPattern,(_,operator:string,amount:string,unit:string|undefined)=>{
  const raw=/^\d{1,3}(?:\.\d{3})+$/.test(amount)?amount.replace(/\./g,''):amount.replace(',','.');
  const scale=/^(juta|jt)$/i.test(unit??'')?1e6:unit?1e3:1;
  const n=Math.floor(Number(raw)*scale)-(/di\s*bawah|kurang dari/i.test(operator)?1:0);
  if(!Number.isSafeInteger(n)||n<0||n>2147483647)invalid=true;
  else budget=budget===null?n:Math.min(budget,n);
  return ' ';
 });
 const tokens=words(text);
 const terms=[...new Set(tokens.filter(t=>!filler.has(t)))];
 return {terms:terms.length?terms:budget===null?tokens:[],budget,invalid};
}
// Explicit constraints must never be replaced by an embedding's loose similarity.
const constrainedTerms=new Set(['gamis','abaya','dress','mukena','hijab','jilbab','kerudung','pashmina','pasmina','bergo','peci','kopiah','songkok','atasan','bawahan','celana','pants','sepatu','shoes','sandal','sendal','tas','outer','setelan','aksesoris','aksesori','kondangan','pernikahan','wedding','kuliah','kampus','kerja','kantor','office','hangout','santai','ibadah','olahraga','budget','anggaran','maksimal','maksimum']);
export function requiresLocalCatalogMatch(query:LocalCatalogQuery){
 return query.invalid||query.budget!==null||query.terms.some(term=>constrainedTerms.has(term)||equivalents.has(term));
}
export function matchLocalCatalog(p:Product,category:string,query:LocalCatalogQuery){
 if(query.invalid||query.budget!==null&&(!Number.isFinite(p.price)||p.price<=0||p.price>query.budget))return false;
 if(!query.terms.length)return true;
 const audience=p.audience==='men'?'pria':p.audience==='women'?'wanita':p.audience==='kids'?'anak':p.audience==='unisex'?'unisex':'';
 const haystack=words([p.name,category,audience,...(p.colors??[]),...(p.sizes??[]),...productDetailParagraphs(p.name,p.note)].join(' '));
 const set=new Set(haystack);
 return query.terms.every(t=>{const group=equivalents.get(t);return group?group.some(word=>set.has(word)):constrainedTerms.has(t)||t.length<3?set.has(t):haystack.some(word=>word.startsWith(t));});
}
