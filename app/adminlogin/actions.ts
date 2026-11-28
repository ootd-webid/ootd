'use server';
import {redirect} from 'next/navigation';
import {configured,supabase} from '../../lib/supabase/server';
import {isAdmin,loginSchema} from '../../lib/auth-policy';
import {reserveLogin} from '../../lib/login-limit';
export async function login(_previous:string,form:FormData):Promise<string>{
const parsed=loginSchema.safeParse({email:form.get('email'),password:form.get('password')});
if(!parsed.success)return 'Email atau kata sandi salah.';
if(!configured())return 'Layanan masuk belum tersedia.';
try{if(!await reserveLogin(parsed.data.email))return 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.'}catch{return 'Layanan masuk sementara tidak tersedia.'}
const sb=await supabase();const {data,error}=await sb.auth.signInWithPassword(parsed.data);
if(error||!isAdmin(data.user)){if(data.user)await sb.auth.signOut();return error?.status===429?'Terlalu banyak percobaan. Coba lagi nanti.':'Email atau kata sandi salah.'}
redirect('/admin/ringkasan');
}
export async function logout(){if(configured()){const sb=await supabase();await sb.auth.signOut()}redirect('/adminlogin')}
