import {requireAdmin} from './auth';
import {z} from 'zod';
export async function autoCategory(name:string,note:string,affiliateUrl='',reviewNotes:string[]=[],optimize=false){
 const sb=await requireAdmin();const {data}=await sb.auth.getSession();if(!data.session)throw Error('Sesi berakhir. Masuk kembali.');
 const endpoint=process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-caption';
 const res=await fetch(endpoint,{method:'POST',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'classify',name,note,affiliate_url:affiliateUrl,review_notes:reviewNotes.slice(0,3).map(x=>x.slice(0,300)),optimize}),signal:AbortSignal.timeout(50000)});
 const value=await res.json();if(!res.ok)throw Error(typeof value.error==='string'?value.error:'Kategori otomatis gagal.');
 const parsed=z.object({category_id:z.uuid(),name:z.string(),source:z.enum(['gemini','keyword']),audience:z.enum(['men','women','kids','unisex','unknown']),optimized_name:z.string().max(200).optional(),link_status:z.enum(['not_requested','unavailable','retrieved']).optional()}).safeParse(value);if(!parsed.success)throw Error('Kategori otomatis tidak valid.');
 return parsed.data;
}
