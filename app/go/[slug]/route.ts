import {after} from 'next/server';
import {recordEvent} from '../../../lib/metrics';
import {publicClient} from '../../../lib/catalog';
import {configured} from '../../../lib/supabase/config';
import {affiliateMarketplace} from '../../../lib/product-input';
import {isPrefetch} from '../../../lib/attribution';
const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'};
function unavailable(status:404|503){
  const title=status===404?'Produk tidak tersedia':'Etalase sementara tidak tersedia';
  return new Response('<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+' | OOTD</title></head><body><main style="max-width:42rem;margin:4rem auto;padding:1rem;font:16px/1.6 system-ui"><h1>'+title+'</h1><p>Silakan kembali ke etalase untuk menemukan produk lain.</p><a href="/#etalase">Kembali ke etalase</a></main></body></html>',{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}
export async function GET(req:Request,{params}:{params:Promise<{slug:string}>}){
  const {slug}=await params;
  if(!/^[a-z0-9][a-z0-9-]{0,250}$/i.test(slug))return unavailable(404);
  if(!configured())return unavailable(503);
  const {data,error}=await publicClient().from('products').select('id,affiliate_url,marketplace').eq('slug',slug).eq('status','active').maybeSingle();
  if(error)return unavailable(503);
  if(!data||affiliateMarketplace(data.affiliate_url)!==data.marketplace)return unavailable(404);
  if(req.method==='GET'&&!isPrefetch(req.headers))after(()=>recordEvent(req,'click',data.id));
  return new Response(null,{status:302,headers:{...headers,Location:data.affiliate_url}});
}
