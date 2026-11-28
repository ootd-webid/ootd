import 'server-only';
import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { normalizeEmail } from './auth-policy';

function limiterClient() {
  const secret = process.env.LOGIN_RATE_LIMIT_SECRET;
  const key = process.env.SUPABASE_SECRET_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!secret || secret.length < 32 || !key || !url) throw new Error('Login limiter not configured');
  return { secret, client: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) };
}

export async function reserveLogin(email: string) {
  const { secret, client } = limiterClient();
  const keyHash = createHmac('sha256', secret).update(normalizeEmail(email)).digest('hex');
  const { data, error } = await client.rpc('reserve_admin_login_v2', { p_key_hash: keyHash });
  if (error || (data !== null && typeof data !== 'string')) throw new Error('Login limiter unavailable');
  return data === null ? null : { keyHash, attempt: data as string };
}

export async function releaseLogin(reservation: { keyHash: string; attempt: string }) {
  const { client } = limiterClient();
  const { error } = await client.rpc('release_admin_login_v2', { p_key_hash: reservation.keyHash, p_attempt: reservation.attempt });
  if (error) throw new Error('Login reservation release failed');
}
