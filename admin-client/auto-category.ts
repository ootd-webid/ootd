import {requireAdmin} from './auth';
import {z} from 'zod';
export const marketSchema=z.object({title:z.string().min(5).max(120).optional(),price:z.number().int().positive().max(2147483647).nullable(),sizes:z.array(z.string().max(48)).max(20),colors:z.array(z.string().max(48)).max(20),description:z.string().max(1600).nullable()});
export type MarketData=z.infer<typeof marketSchema>;
export async function autoCategory(name:string,note:string,affiliateUrl='',optimize=false){
 const sb=await requireAdmin();const {data}=await sb.auth.getSession();if(!data.session)throw Error('Sesi berakhir. Masuk kembali.');
 const endpoint=process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption';
 const res=await fetch(endpoint,{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'classify',name,note,affiliate_url:affiliateUrl,optimize}),signal:AbortSignal.timeout(100000)});
 const value=await res.json();if(!res.ok)throw Error(typeof value?.error==='string'?value.error:'Kategori otomatis gagal.');
 const parsed=z.object({category_id:z.uuid(),name:z.string(),source:z.enum(['openai','gemini','keyword']),audience:z.enum(['men','women','kids','unisex','unknown']),optimized_name:z.string().max(200).optional(),link_status:z.enum(['not_requested','unavailable','retrieved']).optional(),market_data:marketSchema.optional()}).safeParse(value);if(!parsed.success)throw Error('Kategori otomatis tidak valid.');
 return parsed.data;
}

export async function inspectMarket(product:string,force=false){const sb=await requireAdmin();const {data}=await sb.auth.getSession();if(!data.session)throw Error('Sesi berakhir. Masuk kembali.');const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'inspect_market',product_id:product,force}),signal:AbortSignal.timeout(60000)});const result=await r.json();if(!r.ok)throw Error(typeof result.error==='string'?result.error:'Gagal membaca marketplace.');return z.object({link_status:z.enum(['retrieved','unavailable']),market_data:marketSchema,checked_at:z.string().optional()}).parse(result);}

export async function marketQueue(ids:string[]){if(!ids.length)return [];const sb=await requireAdmin();const {data}=await sb.auth.getSession();if(!data.session)return [];const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'market_queue',ids}),signal:AbortSignal.timeout(10000)});if(!r.ok)return [];const parsed=z.object({items:z.array(z.object({product_id:z.uuid(),checked_at:z.string(),market_data:marketSchema}))}).safeParse(await r.json());return parsed.success?parsed.data.items:[];}

export async function describeProduct(name:string,note:string){
 const sb=await requireAdmin(),session=await sb.auth.getSession();
 if(!session.data.session)throw Error('Sesi berakhir. Masuk kembali.');
 const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+session.data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'describe',name,note}),signal:AbortSignal.timeout(45000)});
 const result=await r.json();if(!r.ok)throw Error(result.error||'Deskripsi belum dapat dirapikan.');
 return z.object({description:z.string().min(1).max(3000),source:z.string()}).parse(result);
}

export async function importProductInfo(raw:string){
 const sb=await requireAdmin(),session=await sb.auth.getSession();
 if(!session.data.session)throw Error('Sesi berakhir. Masuk kembali.');
 const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+session.data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'import_product',raw}),signal:AbortSignal.timeout(50000)});
 const value=await r.json().catch(()=>null);if(!r.ok)throw Error(value?.error==='Produk atau platform tidak valid.'?'Layanan Generate belum sinkron dengan Studio. Data tidak hilang.':typeof value.error==='string'?value.error:'Info produk belum dapat diolah.');
 return z.object({title:z.string().min(1).max(200),description:z.string().max(2400),price:z.number().int().positive().max(2147483647).nullable(),link:z.string().max(4096),category:z.string().max(80),source:z.enum(['openai','gemini','local','ai']).optional(),audience:z.enum(['men','women','kids','unisex','unknown'])}).parse(value);
}
