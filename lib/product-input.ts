import { z } from 'zod';
import {cleanDescription} from '../supabase/functions/ootd-caption/clean-description';

import {affiliateMarketplace} from './affiliate-marketplace';
export {affiliateMarketplace} from './affiliate-marketplace';
const productFields = z.object({
  name: z.string().trim().min(1).max(200),
  marketplace: z.enum(['shopee','tokopedia','tiktok_shop','lazada']),
  affiliate_url: z.string().trim().max(4096),
  price: z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(z.number().max(2147483647)),
  category_id: z.uuid(),
  status: z.enum(['draft','active','soldout','hidden']),
  note: z.string().trim().max(3000).transform(cleanDescription),
  sizes: z.string().max(500).transform(value => value.split(',').map(x => x.trim()).filter(Boolean)),
  colors: z.string().max(500).transform(value => value.split(',').map(x => x.trim()).filter(Boolean)),
});
const validMarketplace=(input:{affiliate_url:string;marketplace:string})=>affiliateMarketplace(input.affiliate_url)===input.marketplace;
export const productInput=productFields.refine(validMarketplace,{path:['affiliate_url']});
export const autoCategoryProductInput=productFields.omit({category_id:true}).refine(validMarketplace,{path:['affiliate_url']});
