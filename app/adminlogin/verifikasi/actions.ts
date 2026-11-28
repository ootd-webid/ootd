'use server';
import { redirect } from 'next/navigation';
import { supabase } from '../../../lib/supabase/server';
import { isAuthorizedAdmin } from '../../../lib/auth-policy';

async function ownerClient() {
  const sb = await supabase(true);
  const { data, error } = await sb.auth.getUser();
  if (error || !isAuthorizedAdmin(data.user, process.env.OOTD_ADMIN_EMAIL)) redirect('/adminlogin');
  return sb;
}

export async function enroll() {
  const sb = await ownerClient();
  const factors = await sb.auth.mfa.listFactors();
  if (factors.error || factors.data.totp.length) return { error:'Periksa kembali faktor yang sudah terdaftar.' };
  const result = await sb.auth.mfa.enroll({ factorType:'totp', issuer:'OOTD' });
  if (result.error) return { error:'Pendaftaran gagal. Coba masuk kembali.' };
  return { id:result.data.id, qr:result.data.totp.qr_code };
}

export async function verify(_state:string, form:FormData) {
  const sb = await ownerClient();
  const code = String(form.get('code') ?? '');
  if (!/^\d{6}$/.test(code)) return 'Masukkan kode enam digit.';
  const result = await sb.auth.mfa.challengeAndVerify({ factorId:String(form.get('factor')), code });
  if (result.error) return 'Kode gagal diverifikasi. Gunakan kode terbaru di authenticator.';
  redirect('/admin/ringkasan');
}
