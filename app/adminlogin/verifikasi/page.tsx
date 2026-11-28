import { redirect } from 'next/navigation';
import { supabase, configured } from '../../../lib/supabase/server';
import { isAuthorizedAdmin } from '../../../lib/auth-policy';
import VerifyForm from './form';
export const dynamic = 'force-dynamic';
export const metadata = { title:'Verifikasi admin', robots:{ index:false, follow:false } };
export default async function Verification() {
  if (!configured()) redirect('/adminlogin');
  const sb = await supabase();
  const { data, error } = await sb.auth.getUser();
  if (error || !isAuthorizedAdmin(data.user,process.env.OOTD_ADMIN_EMAIL)) redirect('/adminlogin');
  const factors = await sb.auth.mfa.listFactors();
  return <main className="login" id="main-content"><section className="login-box"><h1>Verifikasi admin</h1>
    {factors.error ? <p role="alert">Faktor autentikasi gagal dimuat. Muat ulang halaman.</p>:<VerifyForm factor={factors.data.totp[0]?.id}/>}
  </section></main>;
}
