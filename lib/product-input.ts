import { z } from 'zod';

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
export const productInput = z.object({
  name: z.string().trim().min(1).max(200),
  marketplace: z.enum(['shopee','tokopedia','tiktok_shop']),
  affiliate_url: z.string().trim().max(4096),
  price: z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647)),
  category_id: z.uuid(),
  status: z.enum(['draft','active','soldout','hidden']),
  note: z.string().trim().max(3000),
  sizes: z.string().max(500).transform(value => value.split(',').map(x => x.trim()).filter(Boolean)),
  colors: z.string().max(500).transform(value => value.split(',').map(x => x.trim()).filter(Boolean)),
}).refine(input => affiliateMarketplace(input.affiliate_url)===input.marketplace, {path:['affiliate_url']});
