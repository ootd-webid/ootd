// Shared deterministic identity cleanup used by import, title fallback and ready Copas.
const noise=/\b(?:terbaru|kekinian|mewah|elegant|premium|keren|viral|terlaris|termurah|best seller|gratis ongkir|stok terbatas|dijamin viral|pasti viral|auto checkout|100% original|genz|gen alpha|gen millenium|gen x|diskon\s*\d+)\b/gi;
export function cleanCatalogIdentity(value:string){
 const clean=String(value??'').normalize('NFKC').replace(/https?:\/\/\S+|www\.\S+|#[\p{L}\p{N}_]+|[<>\u0000-\u001f]/gu,' ')
  .replace(noise,' ').replace(/\s+/g,' ').replace(/^[\s/|,.;:-]+|[\s/|,.;:-]+$/g,'').trim();
 // Preserve negation and numbers. Only remove immediately repeated identical words.
 return clean.replace(/\b([\p{L}]{3,})(?:\s+\1\b)+/giu,'$1');
}
export function boundedIdentity(value:string,max:number){
 if(value.length<=max)return value;
 const prefix=value.slice(0,max),boundary=prefix.lastIndexOf(' ');
 return (boundary>max/2?prefix.slice(0,boundary):prefix).trim();
}
// Detect a positive material / functional claim that is unsupported by explicit source text.
// A styling suggestion is not automatically a claim about the sold product.
const claims=[
 /\b(?:katun|cotton)\b/i,/\b(?:rayon viscose|viscose rayon|rayon|viscose|viskosa)\b/i,
 /\b(?:bengalin|bangalin)\b/i,/\b(?:linen|polyester|satin|jersey|denim|silk|sutra|wool|wol|spandex|nylon|kulit asli)\b/i,
 /\b(?:antibakteri|waterproof|anti gerah|anti kusut|tidak menerawang|tahan air|hipoalergenik)\b/i,
 /\b(?:busui friendly|wudhu friendly)\b/i
];
export function supportedCatalogClaims(text:string,source:string){
 const normalize=(v:string)=>v.toLowerCase().replace(/\s+/g,' ').replace(/\b(?:cotton|katun)\b/g,'katun').replace(/\b(?:bangalin|bengalin)\b/g,'bengalin').replace(/\b(?:viscose rayon|rayon viscose)\b/g,'rayon viscose');
 const known=normalize(source);
 for(const pattern of claims){
  for(const match of text.matchAll(new RegExp(pattern.source,'gi'))){
   const term=normalize(match[0]);
   if(!known.includes(term))return false;
   // Exact term with explicit denial cannot become an affirmative claim.
   const denied=new RegExp('\\b(?:tanpa|bukan|tidak)\\s+(?:berbahan\\s+|bahan\\s+|memiliki\\s+)?'+term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','i');
   if(denied.test(known)&&!denied.test(normalize(text)))return false;
  }
 }
 // Do not turn a negated feature into a positive assertion. Preserve the original
 // wording or reject the rewrite when the feature is mentioned.
 for(const match of source.matchAll(/\b(?:tanpa|bukan|tidak)\s+(?:[\p{L}\p{N}-]+\s+){0,1}[\p{L}\p{N}-]+/giu)){
  const phrase=normalize(match[0]),feature=phrase.split(' ').slice(1).join(' ');
  if(normalize(text).includes(feature)&&!normalize(text).includes(phrase))return false;
 }
 return true;
}
