import { z } from 'zod';

import {affiliateMarketplace} from './affiliate-marketplace';
export {affiliateMarketplace} from './affiliate-marketplace';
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
