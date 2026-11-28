import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(8).max(1024),
});
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
export function isAdmin(user: { app_metadata?: Record<string, unknown> } | null | undefined): boolean {
  return user?.app_metadata?.role === 'admin';
}
export function isAllowedEmail(email: string | undefined, expected: string | undefined): boolean {
  return !!email && !!expected && normalizeEmail(email) === normalizeEmail(expected);
}
export function isAuthorizedAdmin(
  user: { email?: string; app_metadata?: Record<string, unknown> } | null | undefined,
  expected: string | undefined,
): boolean {
  return isAdmin(user) && isAllowedEmail(user?.email, expected);
}
