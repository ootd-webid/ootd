'use server';
import {requireAdmin} from '../../../lib/admin-auth';
import {supabase} from '../../../lib/supabase/server';
export async function changePassword(_state:string,form:FormData){
  await requireAdmin();
  const password=form.get('password');if(typeof password!=='string'||password.length<12||password.length>1024||password!==form.get('confirmation'))return 'Gunakan minimal 12 karakter dan ulangi kata sandi yang sama.';
  const sb=await supabase(true);const result=await sb.auth.updateUser({password});
  return result.error?'Kata sandi gagal diperbarui. Masuk kembali dan coba lagi.':'Kata sandi diperbarui.';
}
