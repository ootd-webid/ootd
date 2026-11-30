export const platforms=['facebook','instagram','tiktok','shopee','comment'] as const;
export type Platform=typeof platforms[number];
export const platformNames:Record<Platform,string>={facebook:'Facebook',instagram:'Instagram',tiktok:'TikTok',shopee:'Shopee Video',comment:'Hashtag komentar'};
export function isPlatform(v:unknown):v is Platform{return typeof v==='string'&&(platforms as readonly string[]).includes(v);}
export function formatCaption(platform:Platform,value:unknown){
 if(!value||typeof value!=='object')throw Error('Format caption tidak valid.');
 const v=value as {caption?:unknown;hashtags?:unknown};
 if(!Array.isArray(v.hashtags)||v.hashtags.some(x=>typeof x!=='string'||!/^#[\p{L}\p{N}_]{1,50}$/u.test(x)))throw Error('Hashtag tidak valid.');
 const tags=[...new Map(v.hashtags.map((tag:string)=>[tag.toLowerCase(),tag])).values()];
 if(platform==='comment'){
  if(tags.length<5||tags.length>12)throw Error('Jumlah hashtag komentar tidak valid.');
  return {text:tags.join(' '),fingerprint:tags.map(x=>x.toLowerCase()).sort().join(' ')};
 }
 if(typeof v.caption!=='string'||!v.caption.trim()||/#|https?:\/\/|www\./i.test(v.caption))throw Error('Isi caption tidak valid.');
 const body=v.caption.trim();
 // A clear affiliate label is always part of the platform limit.
 const disclosure='#afiliasi';
 const hashtags=tags.filter(x=>x.toLowerCase()!==disclosure);
 if(hashtags.length<1||hashtags.length>4)throw Error('Jumlah hashtag tidak valid.');
 hashtags.push(disclosure);
 const text=body+'\n\n'+hashtags.join(' ');
 const limit=platform==='shopee'?150:platform==='tiktok'?500:platform==='instagram'?1500:2000;
 if(text.length>limit)throw Error('Caption melebihi batas karakter.');
 const fingerprint=body.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 if(!fingerprint)throw Error('Isi caption kosong.');
 return {text,fingerprint};
}
