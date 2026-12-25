import {factTokens,usesSupportedFacts} from './content-policy.ts';
import {supportedCatalogClaims} from './catalog-facts.ts';
// Server-side allowlist: only marketplace URLs; no direct scraping, cookies or arbitrary fetch.
const hosts = {
  shopee: ['shopee.co.id', 's.shopee.co.id', 'shope.ee'],
  tokopedia: ['tokopedia.com', 'www.tokopedia.com', 'tk.tokopedia.com', 'tokopedia.link'],
  lazada: ['lazada.co.id','www.lazada.co.id','s.lazada.co.id','lzd.co'],
  tiktok_shop: ['shop.tiktok.com', 'vt.tiktok.com', 'vm.tiktok.com', 'www.tiktok.com'],
};
export function affiliateMarketplace(value:string) {
  try {
    const url = new URL(value);
    if(url.hostname==='vt.tokopedia.com'){
      return /^https:\/\/vt\.tokopedia\.com\/t\/[A-Za-z0-9_-]+\/?(?:[?#][^\s\\]*)?$/.test(value)&&!url.username&&!url.password&&!url.port?'tiktok_shop':undefined;
    }
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      url.pathname.length > 1 ? Object.entries(hosts).find(([,list])=>list.includes(url.hostname))?.[0] : undefined;
  } catch { return undefined; }
}

export type LinkStatus='not_requested'|'unavailable'|'retrieved';
// Only unambiguous whole-phrase aliases, for title validation, not general factual claims.
function titleFacts(s:string){
 return s.toLowerCase().replace(/\b(?:long skirt|rok panjang)\b/g,'rok panjang').replace(/\b(?:tote bag|tas tote)\b/g,'tas tote').replace(/\b(?:bengalin|bangalin)\b/g,'bengalin');
}
export function safeTitle(value:unknown,original:string,facts?:string):string{
 if(typeof value!=='string')return original;
 const title=value.normalize('NFC').replace(/\s+/g,' ').trim();
 if(title.length<5||title.length>120||/[<>\u0000-\u001f\u007f]/.test(title)||/https?:|www\.|#[\p{L}\p{N}]|\b(?:termurah|terlaris|viral|diskon|gratis ongkir|100% original|dijamin|best seller)\b/iu.test(title))return original;
 const tokens=factTokens(title),frequency=new Map<string,number>();for(const token of tokens)frequency.set(token,(frequency.get(token)??0)+1);
 if([...frequency].some(([token,n])=>token.length>2&&n>2)||/\b(?:fyp|for you|trending|hot sale|flash sale|paling murah)\b/i.test(title))return original;
 if(facts!==undefined&&(!usesSupportedFacts(titleFacts(title),titleFacts(facts))||!supportedCatalogClaims(title,facts)))return original;
 return title;
}
// Match the requested URL or an independently identifiable canonical product.
function productIdentity(u:URL,market:string):string|null{
 const path=u.pathname.replace(/\/+$/,'');
 if(market==='shopee'&&u.hostname==='shopee.co.id'){
  const m=/^\/(?:product|opaanlp)\/(\d+)\/(\d+)$/.exec(path)||/-i\.(\d+)\.(\d+)$/.exec(path);
  return m?'shopee:'+m[1]+':'+m[2]:null;
 }
 if(market==='tokopedia'&&['tokopedia.com','www.tokopedia.com'].includes(u.hostname)&&/^\/[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(path))return 'tokopedia:'+path.toLowerCase();
 if(market==='tiktok_shop'&&['shop.tiktok.com','www.tiktok.com'].includes(u.hostname)){const m=/\/(?:product|pdp)\/(\d+)$/.exec(path);return m?'tiktok:'+m[1]:null;}
 return null;
}
export function sameMarketplaceURL(original:string,retrieved:string):boolean{
 const market=affiliateMarketplace(original);if(!market||affiliateMarketplace(retrieved)!==market)return false;
 const a=new URL(original),b=new URL(retrieved);a.hash='';b.hash='';
 if(a.href===b.href)return true;
 const identity=productIdentity(a,market);return identity!==null&&identity===productIdentity(b,market);
}
export function retrievedMarketplace(candidate:unknown,original:string):boolean{
 const market=affiliateMarketplace(original);
 if(!market||!candidate||typeof candidate!=='object')return false;
 const metadata=(candidate as {urlContextMetadata?:{urlMetadata?:unknown[]}}).urlContextMetadata?.urlMetadata;
 return Array.isArray(metadata)&&metadata.some(item=>{
  if(!item||typeof item!=='object')return false;
  const m=item as {retrievedUrl?:unknown;urlRetrievalStatus?:unknown};
  return m.urlRetrievalStatus==='URL_RETRIEVAL_STATUS_SUCCESS'&&typeof m.retrievedUrl==='string'&&sameMarketplaceURL(original,m.retrievedUrl);
 });
}
