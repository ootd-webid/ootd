import 'server-only';
import {createHmac} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
export async function reserveLogin(email:string):Promise<boolean>{
const secret=process.env.LOGIN_RATE_LIMIT_SECRET;
const key=process.env.SUPABASE_SECRET_KEY;
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
if(!secret||secret.length<32||!key||!url)throw new Error('Login limiter not configured');
const hash=createHmac('sha256',secret).update(email.trim().toLowerCase()).digest('hex');
const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
const {data,error}=await client.rpc('reserve_admin_login',{p_key_hash:hash});
if(error)throw new Error('Login limiter unavailable');
return data===true;
}