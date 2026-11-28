import {after} from 'next/server';
import {recordEvent} from '../../../lib/metrics';
import {publicClient} from '../../../lib/catalog';
import {affiliateMarketplace} from '../../../lib/product-input';
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
  const {slug}=await params;
  const {data}=await publicClient().from('products').select('id,affiliate_url,marketplace').eq('slug',slug).eq('status','active').maybeSingle();
  if(!data||affiliateMarketplace(data.affiliate_url)!==data.marketplace)return new Response('Produk tidak tersedia.',{status:404});
  after(()=>recordEvent(req,'click',data.id));
  return new Response(null,{status:302,headers:{Location:data.affiliate_url,'Cache-Control':'no-store'}});
}
