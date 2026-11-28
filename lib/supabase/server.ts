import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { sessionCookieOptions, isProjectAuthCookie } from './config';
export { configured } from './config';

// The proxy refreshes cookies for server components. Server actions explicitly opt into writes.
export async function supabase(writable = false) {
  const jar = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { cookies: {
      getAll: () => jar.getAll(),
      setAll(items) {
        if (!writable) return;
        for (const { name, value, options } of items) {
          jar.set(name, value, { ...options, ...sessionCookieOptions() });
        }
      },
    } },
  );
}

export async function clearProjectAuthCookies() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return;
  const jar = await cookies();
  for (const { name } of jar.getAll()) {
    if (isProjectAuthCookie(name, url)) {
      jar.set(name, '', { ...sessionCookieOptions(), maxAge: 0 });
    }
  }
}
