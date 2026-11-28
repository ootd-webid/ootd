import {productHref} from './site-paths';
export type TrafficSource='Instagram'|'TikTok'|'WhatsApp';
export function trafficSource(value:string|null|undefined):TrafficSource|null{
  const v=(value??'').trim().toLowerCase();
  if(/^(ig|instagram)$|(^|\.)instagram\.com$/.test(v))return 'Instagram';
  if(/^tiktok$|(^|\.)tiktok\.com$/.test(v))return 'TikTok';
  if(/^(wa|whatsapp)$|(^|\.)whatsapp\.com$|^wa\.me$/.test(v))return 'WhatsApp';
  return null;
}
export function referrerHost(value:string|null|undefined){
  try{const u=new URL(value??'');return ['http:','https:'].includes(u.protocol)?u.hostname.slice(0,253):'';}catch{return '';}
}
export function affiliateHref(slug:string,source:TrafficSource|null){
  return '/go/'+encodeURIComponent(slug)+(source?'?src='+encodeURIComponent(source):'');
}
export function shareProduct(slug:string){const url=new URL(productHref(slug),'https://ootd.web.id');url.searchParams.set('src','wa');return url.toString();}
export function isPrefetch(headers:Headers){return /prefetch|prerender/i.test([headers.get('purpose'),headers.get('sec-purpose'),headers.get('x-purpose')].join(' '))||headers.has('next-router-prefetch');}
