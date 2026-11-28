'use server';
import { redirect } from 'next/navigation';
import { clearProjectAuthCookies, configured, supabase } from '../../lib/supabase/server';
import { isAllowedEmail, isAuthorizedAdmin, loginSchema } from '../../lib/auth-policy';
import { releaseLogin, reserveLogin } from '../../lib/login-limit';

const invalid = 'Email atau kata sandi salah.';

export async function login(_previous: string, form: FormData): Promise<string> {
  const parsed = loginSchema.safeParse({ email: form.get('email'), password: form.get('password') });
  if (!parsed.success) return invalid;
  const expected = process.env.OOTD_ADMIN_EMAIL;
  if (!configured() || !expected) return 'Layanan masuk belum tersedia.';
  // OOTD has one owner; do not allocate DB rows for arbitrary submitted addresses.
  if (!isAllowedEmail(parsed.data.email, expected)) return invalid;

  let reservation: Awaited<ReturnType<typeof reserveLogin>>;
  try {
    reservation = await reserveLogin(parsed.data.email);
    if (!reservation) return 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.';
  } catch {
    return 'Layanan masuk sementara tidak tersedia.';
  }

  try {
    const sb = await supabase(true);
    const { data, error } = await sb.auth.signInWithPassword(parsed.data);
    if (error || !isAuthorizedAdmin(data.user, expected)) {
      if (data.session) {
        try { await sb.auth.signOut({ scope: 'local' }); }
        finally { await clearProjectAuthCookies(); }
      }
      return error?.status === 429 ? 'Terlalu banyak percobaan. Coba lagi nanti.' : invalid;
    }
    // A successful login consumes no failure slot; only its own reservation is released.
    try { await releaseLogin(reservation); } catch { /* Slot expires; do not revoke a valid login. */ }
  } catch {
    await clearProjectAuthCookies();
    return 'Layanan masuk sementara tidak tersedia.';
  }
  redirect('/adminlogin/verifikasi');
}

export async function logout() {
  let revoked = false;
  try {
    if (configured()) {
      const sb = await supabase(true);
      const { error } = await sb.auth.signOut({ scope: 'local' });
      revoked = !error;
    }
  } catch {
    revoked = false;
  } finally {
    await clearProjectAuthCookies();
  }
  redirect(revoked ? '/adminlogin' : '/adminlogin?logout=local');
}
