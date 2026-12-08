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

export function repeatedOpening(candidate:string,recent:unknown):boolean{
 const opening=words(candidate).slice(0,6);
 if(opening.length<6||!Array.isArray(recent))return false;
 return recent.slice(0,8).some(row=>words(historyText(row)).slice(0,6).join(' ')===opening.join(' '));
}
// Choose an underused angle from the history that already exists. This is
// a local heuristic, not persisted model-declared angle metadata.
export function nextContentAngle<T extends string>(angles:readonly T[],recent:readonly string[],attempt=0):T{
 const cues=[/\b(lagi|sehari|harian|hangout)\b/i,/\b(detail|potongan|motif|bahan)\b/i,/\b(padukan|padu padan|kombinasi)\b/i,/\b(pilih|memilih|pertimbangkan)\b/i,/\b(acara|bepergian|kerja|salat)\b/i,/\b(banding|bedanya|model lain)\b/i];
 const counts=angles.map((angle,i)=>({angle,i,count:recent.slice(0,8).filter(s=>cues[i]?.test(s)).length}));
 counts.sort((a,b)=>a.count-b.count||a.i-b.i);
 return counts[attempt%counts.length].angle;
}
