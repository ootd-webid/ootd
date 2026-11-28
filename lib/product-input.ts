import { z } from 'zod';

const hosts = {
  shopee: ['shopee.co.id', 's.shopee.co.id', 'shope.ee'],
  tokopedia: ['tokopedia.com', 'www.tokopedia.com', 'tk.tokopedia.com', 'tokopedia.link'],
  tiktok_shop: ['shop.tiktok.com', 'vt.tiktok.com', 'vm.tiktok.com', 'www.tiktok.com'],
};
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
}).refine(input => {
  try {
    const url = new URL(input.affiliate_url);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      hosts[input.marketplace].includes(url.hostname) && url.pathname.length > 1;
  } catch { return false; }
}, { path: ['affiliate_url'] });
