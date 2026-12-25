export const marketplaceLabels={shopee:'Shopee',tokopedia:'Tokopedia',tiktok_shop:'TikTok Shop',lazada:'Lazada'} as const;
export type Marketplace=keyof typeof marketplaceLabels;
export const marketplaces=Object.keys(marketplaceLabels) as Marketplace[];
const hosts = {
  shopee: ['shopee.co.id', 's.shopee.co.id', 'shope.ee'],
  tokopedia: ['tokopedia.com', 'www.tokopedia.com', 'tk.tokopedia.com', 'tokopedia.link'],
  lazada: ['lazada.co.id','www.lazada.co.id','s.lazada.co.id','lzd.co'],
  tiktok_shop: ['shop.tiktok.com', 'vt.tiktok.com', 'vm.tiktok.com', 'www.tiktok.com'],
};
export function affiliateMarketplace(value:string):Marketplace|undefined {
  try {
    const url = new URL(value);
    if(url.hostname==='vt.tokopedia.com'){
      return /^https:\/\/vt\.tokopedia\.com\/t\/[A-Za-z0-9_-]+\/?(?:[?#][^\s\\]*)?$/.test(value)&&!url.username&&!url.password&&!url.port?'tiktok_shop':undefined;
    }
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      url.pathname.length > 1 ? Object.entries(hosts).find(([,list])=>list.includes(url.hostname))?.[0] as Marketplace|undefined : undefined;
  } catch { return undefined; }
}

/** Accept one TikTok Shop URL copied with an app share message. Never pick between multiple links. */
export function pastedMarketplaceLink(raw:string){
 const value=raw.trim();
 const links=value.match(/https?:\/\/[^\s<>"“”]+/gi)??[];
 if(links.length!==1)return value;
 const url=links[0];
 return affiliateMarketplace(url)==='tiktok_shop'?url:value;
}
