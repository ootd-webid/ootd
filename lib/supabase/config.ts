export function configured(): boolean {
  return !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

export function sessionCookieOptions() {
  return { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' };
}

// Match only the auth cookie/chunks for this project's default Supabase storage key.
export function isProjectAuthCookie(name: string, projectUrl: string): boolean {
  const ref = new URL(projectUrl).hostname.split('.')[0];
  const base = 'sb-' + ref + '-auth-token';
  if (name === base || name === base + '-code-verifier') return true;
  const prefix = base + '.';
  return name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length));
}
