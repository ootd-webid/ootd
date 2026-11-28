import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { configured, supabase } from './supabase/server';
import { isAuthorizedAdmin } from './auth-policy';

const getAdmin = cache(async () => {
  if (!configured() || !process.env.OOTD_ADMIN_EMAIL) return null;
  try {
    const sb = await supabase();
    const { data: { user }, error } = await sb.auth.getUser();
    if (error || !user || !isAuthorizedAdmin(user, process.env.OOTD_ADMIN_EMAIL)) return null;
    const assurance = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    return assurance.data?.currentLevel === 'aal2' ? { sb, user } : null;
  } catch {
    return null;
  }
});

// Use in every admin page, route handler or mutation, not only the shared layout.
export async function requireAdmin() {
  const admin = await getAdmin();
  if (!admin) redirect('/adminlogin');
  return admin;
}
