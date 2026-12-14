import {containsCommercialBoilerplate} from './content-quality.ts';
export const platforms=['facebook','instagram','tiktok','shopee','comment'] as const;
export type Platform=typeof platforms[number];
export const platformNames:Record<Platform,string>={facebook:'Facebook',instagram:'Instagram',tiktok:'TikTok',shopee:'Shopee Video',comment:'Hashtag komentar'};
export function isPlatform(v:unknown):v is Platform{return typeof v==='string'&&(platforms as readonly string[]).includes(v);}
const validTag=(v:unknown):v is string=>typeof v==='string'&&/^#[\p{L}\p{N}_]{1,50}$/u.test(v);
// Commercial status is not marketing copy. Manual posting must use platform disclosure.
export const commercialTag=(tag:string)=>/afiliasi|affiliate|komisi|commission|iklan|sponsor|paid_?partnership|paid_?promotion/i.test(tag)||/^#(?:ad|ads|advertisement)$/i.test(tag);
const unique=(tags:string[])=>[...new Map(tags.map(tag=>[tag.toLowerCase(),tag])).values()];
export const instagramCTA='Cek produknya melalui link di bio.';
export function instagramBody(body:string){const clean=body.trim();return /\blink\s+(?:yang\s+ada\s+)?di\s+bio\b/i.test(clean)?clean:clean+'\n\n'+instagramCTA;}
// Convert the internal trailing sentinel only at the public copy boundary.
// Copas returns only editorial copy; the publisher handles disclosure separately.
export function publicCopyCaption(text:string){return text.replace(/(?:^|\n)\s*(?:Saya dapat menerima komisi\.|Iklan)\s*(?=\n|$)/gi,'').replace(/#(?:[\p{L}\p{N}_]*)(?:afiliasi|affiliate|komisi|commission)[\p{L}\p{N}_]*/giu,()=>'').replace(/\b(?:afiliasi|affiliate)\b/giu,'').replace(/[ \t]+$/gm,'').trim();}
export function formatCaption(platform:Platform,value:unknown,required:string[],includeProductTags=false){
 if(!value||typeof value!=='object')throw Error('Format caption tidak valid.');
 if(!Array.isArray(required)||required.length!==4||!required.every(validTag)||unique(required).length!==4||required.some(commercialTag))throw Error('Aturan hashtag belum tersedia.');
 const v=value as {caption?:unknown;hashtags?:unknown};
 const base=required.filter(x=>!commercialTag(x));
 if(platform==='comment'){
  const extra=Array.isArray(v.hashtags)?v.hashtags.filter(validTag).filter(tag=>!commercialTag(tag)&&!/^#(?:fyp|foryou|viral|followforfollow|likeforlike)$/i.test(tag)):[];
  const tags=unique(includeProductTags?[required[3],required[2],...extra,...base].filter(tag=>!commercialTag(tag)):extra.filter(tag=>!base.some(x=>x.toLowerCase()===tag.toLowerCase()))).slice(0,includeProductTags?30:20);
  if(!tags.length)throw Error('Bank hashtag komentar belum tersedia.');
  return {text:tags.join(' '),fingerprint:tags.map(x=>x.toLowerCase()).sort().join(' ')};
 }
 if(typeof v.caption!=='string'||!v.caption.trim()||/https?:\/\/|www\.|\bRp\.?\s*\d|\b(?:harga|diskon|promo)\s*:?\s*\d/i.test(v.caption))throw Error('Isi caption tidak valid.');
 let body=v.caption.replace(/#[\p{L}\p{N}_]+/gu,'').trim();
 if(containsCommercialBoilerplate(body))throw Error('Isi caption tidak valid.');
 if(/\b(?:auto checkout|dijamin viral|pasti viral|terlaris|termurah|best seller|100% original|gratis ongkir|stok terbatas|diskon\s*\d)\b/i.test(body))throw Error('Klaim promosi belum terverifikasi.');
 if(platform==='instagram')body=instagramBody(body);
 const suffix='\n\n'+(platform==='instagram'?[base[2],'#afiliasi'].join(' '):[...base,'#afiliasi'].join(' '));
 const limit=platform==='shopee'?150:platform==='tiktok'?500:platform==='instagram'?1500:2000;
 if(platform==='shopee'&&body.length+suffix.length>limit){
  const n=limit-suffix.length-1,cut=body.slice(0,n);const boundary=cut.lastIndexOf(' ');
  body=(boundary>n/2?cut.slice(0,boundary):cut).trimEnd().replace(/[,\s;:]+$/,'')+'…';
 }
 const text=body+suffix;
 if(text.length>limit)throw Error('Caption melebihi batas karakter.');
 const fingerprint=body.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 if(!fingerprint)throw Error('Isi caption kosong.');
 return {text,fingerprint};
}
