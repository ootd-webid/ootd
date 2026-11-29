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
