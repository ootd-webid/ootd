import {requireAdmin} from './auth';
export const stalePriceDate=()=>new Date(Date.now()-30*86400000).toISOString();
export async function requestSocial<T>(action:string,body:Record<string,unknown>={}):Promise<T>{
 const client=await requireAdmin();const s=await client.auth.getSession();if(!s.data.session)throw Error('Sesi berakhir.');
 const r=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+'/functions/v1/ootd-social',{method:'POST',cache:'no-store',headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'',Authorization:'Bearer '+s.data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action,...body})});
 const d=await r.json();if(!r.ok)throw Error(d.error||'Automasi gagal dimuat.');return d;
}
