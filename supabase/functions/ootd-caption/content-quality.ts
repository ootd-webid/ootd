// Local quality checks; no additional provider calls, scores, or invented facts.
function words(value:string){
 return value.normalize('NFKC').toLowerCase().replace(/https?:\/\/\S+|www\.\S+|#[\p{L}\p{N}_]+/gu,' ').match(/[\p{L}\p{N}]+/gu)??[];
}
function historyText(value:unknown):string{
 if(typeof value==='string')return value;
 if(value&&typeof value==='object'&&!Array.isArray(value)){
  const row=value as Record<string,unknown>;
  return typeof row.caption==='string'?row.caption:typeof row.body==='string'?row.body:'';
 }
 return '';
}
export function repeatedContent(candidate:string,recent:unknown):boolean{
 const tokens=words(candidate),normalized=tokens.join(' '),a=new Set(tokens);
 if(!normalized||!Array.isArray(recent))return false;
 return recent.slice(0,12).some(row=>{
  const other=words(historyText(row).slice(0,4000));
  if(!other.length)return false;
  if(normalized===other.join(' '))return true;
  const b=new Set(other);
  if(a.size<8||b.size<8)return false;
  const shared=[...a].filter(t=>b.has(t)).length;
  return shared/(a.size+b.size-shared)>=0.85;
 });
}
export function containsUnsupportedPromotion(value:string):boolean{
 return /\b(?:dijamin viral|pasti viral|terlaris|termurah|best seller|100% original|gratis ongkir|stok terbatas|diskon\s*\d|auto checkout)\b/i.test(value);
}
export function acceptableContent(value:string,recent:unknown):boolean{
 return !containsUnsupportedPromotion(value)&&!repeatedContent(value,recent);
}
export const variationGuidance='Pilih satu sudut yang berbeda dari contoh terdahulu. Jangan sekadar mengganti sinonim atau tanda baca. Gunakan pembuka yang spesifik, manfaat yang didukung data, atau tips padu padan konkret; cukup satu gagasan utama. Hindari nada menggurui dan ajakan membeli yang berulang.';
