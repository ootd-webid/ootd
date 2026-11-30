export const audienceLabels={men:'Pria',women:'Wanita',kids:'Anak',unisex:'Unisex',unknown:'Belum terklasifikasi'} as const;
export type Audience=keyof typeof audienceLabels;
export function isAudience(value:unknown):value is Audience{return typeof value==='string'&&Object.prototype.hasOwnProperty.call(audienceLabels,value);}
export function fallbackAudience(name:string,note:string,category:string):Audience{
 const classify=(s:string):Audience=>{
  if(/\b(?:unisex|pria\s*(?:dan|&|\/|atau)\s*wanita|wanita\s*(?:dan|&|\/|atau)\s*pria|men\s*(?:and|&|\/)\s*women)\b/i.test(s))return 'unisex';
  if(/\b(?:anak|balita|bayi|kids|baby|toddler|boys|girls)\b/i.test(s))return 'kids';
  const men=/\b(?:pria|laki[ -]laki|cowok|men|mens|lelaki|ikhwan)\b/i.test(s),women=/\b(?:wanita|perempuan|cewek|women|womens|bumil|busui|muslimah|ladies)\b/i.test(s);
  return men===women?'unknown':men?'men':'women';
 };
 const title=classify(name);if(title!=='unknown')return title;
 const desc=classify(note);if(desc!=='unknown')return desc;
 return category==='hijab'||/\babaya\b/i.test(name)?'women':'unknown';
}
export function matchesAudience(value:unknown,filter:string):boolean{return !filter||(isAudience(value)?value:'unknown')===filter;}
