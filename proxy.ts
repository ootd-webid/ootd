import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { isAuthorizedAdmin } from './lib/auth-policy';
import { configured, sessionCookieOptions } from './lib/supabase/config';
import { adminCsp } from './lib/security-headers';

export async function proxy(req: NextRequest) {
  const nonce = randomBytes(18).toString('base64');
  const csp = adminCsp(nonce, process.env.NODE_ENV !== 'production');
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('Content-Security-Policy', csp);
  requestHeaders.set('x-nonce', nonce);
  function next() {
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set('Content-Security-Policy', csp);
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return response;
  }
  let res = next();
  const admin = req.nextUrl.pathname === '/admin' || req.nextUrl.pathname.startsWith('/admin/');
  function deny(path = '/adminlogin') {
    const response = NextResponse.redirect(new URL(path, req.url));
    for (const cookie of res.cookies.getAll()) response.cookies.set(cookie);
    response.headers.set('Cache-Control', 'private, no-store');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return response;
  }

  if (!configured() || !process.env.OOTD_ADMIN_EMAIL) return admin ? deny() : res;
  // No session refresh is needed for the public login page itself.
  if (!admin) return res;

  try {
    const sb = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { cookies: {
        getAll: () => req.cookies.getAll(),
        setAll(items) {
          for (const { name, value } of items) req.cookies.set(name, value);
          requestHeaders.set('cookie', req.cookies.toString());
          const previous = res.cookies.getAll();
          res = next();
          for (const cookie of previous) res.cookies.set(cookie);
          for (const { name, value, options } of items) {
            res.cookies.set(name, value, { ...options, ...sessionCookieOptions() });
          }
        },
      } },
    );
    const { data: { user }, error } = await sb.auth.getUser();
    if (error || !isAuthorizedAdmin(user, process.env.OOTD_ADMIN_EMAIL)) return deny();
    const assurance = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    return assurance.data?.currentLevel === 'aal2' ? res : deny('/adminlogin/verifikasi');
  } catch {
    return deny();
  }
}
export const config = { matcher: ['/admin/:path*', '/adminlogin/:path*'] };
