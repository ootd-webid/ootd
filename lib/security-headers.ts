import { createHash } from 'node:crypto';
import { themeInit } from './theme-config';
const themeHash = createHash('sha256').update(themeInit).digest('base64');
export function adminCsp(nonce: string, development = false) {
  return [
    "default-src 'self'",
    "script-src 'self' 'nonce-" + nonce + "' 'sha256-" + themeHash + "' 'strict-dynamic'" + (development ? " 'unsafe-eval'" : ''),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://iwpnvfoyjxhgaiegnaza.supabase.co",
    "font-src 'self'",
    "connect-src 'self'" + (development ? ' ws: wss:' : ''),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
