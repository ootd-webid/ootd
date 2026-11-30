// Server-side allowlist: only marketplace URLs; no direct scraping, cookies or arbitrary fetch.
const hosts = {
  shopee: ['shopee.co.id', 's.shopee.co.id', 'shope.ee'],
  tokopedia: ['tokopedia.com', 'www.tokopedia.com', 'tk.tokopedia.com', 'tokopedia.link'],
  tiktok_shop: ['shop.tiktok.com', 'vt.tiktok.com', 'vm.tiktok.com', 'www.tiktok.com'],
};
export function affiliateMarketplace(value:string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      url.pathname.length > 1 ? Object.entries(hosts).find(([,list])=>list.includes(url.hostname))?.[0] : undefined;
  } catch { return undefined; }
}

export type LinkStatus='not_requested'|'unavailable'|'retrieved';
export function safeTitle(value:unknown,original:string):string{
 if(typeof value!=='string')return original;
 const title=value.normalize('NFC').replace(/\s+/g,' ').trim();
 if(title.length<5||title.length>120||/[<>\u0000-\u001f\u007f]/.test(title)||/https?:|www\.|#[\p{L}\p{N}]|\b(?:termurah|terlaris|viral|diskon|gratis ongkir|100% original|dijamin|best seller)\b/iu.test(title))return original;
 return title;
}
export function retrievedMarketplace(candidate:unknown,original:string):boolean{
 const market=affiliateMarketplace(original);
 if(!market||!candidate||typeof candidate!=='object')return false;
 const metadata=(candidate as {urlContextMetadata?:{urlMetadata?:unknown[]}}).urlContextMetadata?.urlMetadata;
 return Array.isArray(metadata)&&metadata.some(item=>{
  if(!item||typeof item!=='object')return false;
  const m=item as {retrievedUrl?:unknown;urlRetrievalStatus?:unknown};
  return m.urlRetrievalStatus==='URL_RETRIEVAL_STATUS_SUCCESS'&&typeof m.retrievedUrl==='string'&&affiliateMarketplace(m.retrievedUrl)===market;
 });
}
