import {requireAdmin} from './auth';
import {z} from 'zod';
import {classificationResponse,importProductResponse,descriptionResponse} from '../lib/product-generation-response';
const factSchema=z.object({kind:z.enum(['title','brand','shop','category','material','texture','pattern','design','size','measurement','color','price','package','care']),value:z.string().max(180),quote:z.string().max(300),source:z.enum(['url','photo','metadata']),photo:z.number().int().min(1).max(3).optional()});
export type ResearchFact=z.infer<typeof factSchema>;
export const marketSchema=z.object({facts:z.array(factSchema).max(80).optional(),title:z.string().min(5).max(120).optional(),price:z.number().int().positive().max(2147483647).nullable(),sizes:z.array(z.string().max(48)).max(20),colors:z.array(z.string().max(48)).max(20),description:z.string().max(3000).nullable()});
export type MarketData=z.infer<typeof marketSchema>;
const researchStatus=z.enum(['not_requested','retrieved','unavailable','quota','not_configured','unresolved']);
const researchSchema=z.object({facts:z.array(factSchema).max(80),link_status:researchStatus,photo_status:researchStatus,canonical_url:z.string().max(4096).nullable(),description:z.string().max(3000).nullable(),title:z.string().max(120).nullable(),sizes:z.array(z.string().max(48)).max(20),colors:z.array(z.string().max(48)).max(20),price:z.number().int().positive().max(2147483647).nullable(),cached:z.boolean().optional(),more_photos:z.boolean().optional(),partial:z.boolean().optional(),photo_paths:z.array(z.string().max(200)).max(3).optional()});
export type ResearchResult=z.infer<typeof researchSchema>;
export async function researchProduct(input:{name:string;note:string;link:string;productId?:string;assets:string[];confirmed:boolean;automatic?:boolean;batch?:number}){
 const sb=await requireAdmin(),session=await sb.auth.getSession();
 if(!session.data.session)throw Error('Sesi berakhir. Masuk kembali.');
 const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+session.data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'research_product',name:input.name,note:input.note,affiliate_url:input.link,product_id:input.productId??null,assets:input.assets,original_confirmed:input.confirmed,batch:input.batch??0,auto_photos:input.automatic===true&&!input.assets.length}),signal:AbortSignal.timeout(85000)});
 const value=await r.json().catch(()=>null);
 if(!r.ok)throw Error(typeof value?.error==='string'?value.error:'Riset belum tersedia. Data produk tetap utuh.');
 const result=researchSchema.safeParse(value);if(!result.success)throw Error('Hasil riset belum lengkap. Data produk tetap utuh.');return result.data;
}
export async function autoCategory(name:string,note:string,affiliateUrl='',optimize=false){
 const sb=await requireAdmin();const {data}=await sb.auth.getSession();if(!data.session)throw Error('Sesi berakhir. Masuk kembali.');
 const endpoint=process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption';
 const res=await fetch(endpoint,{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'classify',name,note,affiliate_url:affiliateUrl,optimize}),signal:AbortSignal.timeout(100000)});
 const value=await res.json();if(!res.ok)throw Error(typeof value?.error==='string'?value.error:'Kategori otomatis gagal.');
 const parsed=classificationResponse.extend({market_data:marketSchema.optional()}).safeParse(value);if(!parsed.success)throw Error('Kategori otomatis tidak valid.');
 return parsed.data;
}

export async function inspectMarket(product:string,force=false){const sb=await requireAdmin();const {data}=await sb.auth.getSession();if(!data.session)throw Error('Sesi berakhir. Masuk kembali.');const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'inspect_market',product_id:product,force}),signal:AbortSignal.timeout(60000)});const result=await r.json();if(!r.ok)throw Error(typeof result.error==='string'?result.error:'Gagal membaca marketplace.');return z.object({link_status:z.enum(['retrieved','unavailable']),market_data:marketSchema,facts:z.array(factSchema).optional(),checked_at:z.string().optional()}).parse(result);}

export async function marketQueue(ids:string[]){if(!ids.length)return [];const sb=await requireAdmin();const {data}=await sb.auth.getSession();if(!data.session)return [];const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'market_queue',ids}),signal:AbortSignal.timeout(10000)});if(!r.ok)return [];const parsed=z.object({items:z.array(z.object({product_id:z.uuid(),checked_at:z.string(),market_data:marketSchema}))}).safeParse(await r.json());return parsed.success?parsed.data.items:[];}

export async function describeProduct(name:string,note:string,affiliateUrl=''){
 const sb=await requireAdmin(),session=await sb.auth.getSession();
 if(!session.data.session)throw Error('Sesi berakhir. Masuk kembali.');
 const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+session.data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'describe',name,note,editor_text:!affiliateUrl,affiliate_url:affiliateUrl}),signal:AbortSignal.timeout(70000)});
 const result=await r.json().catch(()=>null);if(!r.ok)throw Error(typeof result?.error==='string'?result.error:'Deskripsi belum dapat diperluas. Data di form tidak hilang.');
 const parsed=descriptionResponse.safeParse(result);if(!parsed.success)throw Error('Respons deskripsi belum lengkap. Data produk tetap tersimpan di form.');return parsed.data;
}

export async function importProductInfo(raw:string){
 const sb=await requireAdmin(),session=await sb.auth.getSession();
 if(!session.data.session)throw Error('Sesi berakhir. Masuk kembali.');
 const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption',{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+session.data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'import_product',raw}),signal:AbortSignal.timeout(50000)});
 const value=await r.json().catch(()=>null);if(!r.ok)throw Error(value?.error==='Produk atau platform tidak valid.'?'Layanan Generate belum sinkron dengan Studio. Data tidak hilang.':typeof value?.error==='string'?value.error:'Info produk belum dapat diolah.');
 const parsed=importProductResponse.safeParse(value);if(!parsed.success)throw Error('Respons Generate belum lengkap. Data di form tidak hilang.');return parsed.data;
}
