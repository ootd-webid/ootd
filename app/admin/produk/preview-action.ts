'use server';
import { requireAdmin } from '../../../lib/admin-auth';
import { lookupAffiliate } from '../../../lib/affiliate-preview';
export async function previewLink(value:string) {
  await requireAdmin();
  if(typeof value!=='string') return null;
  try { return await lookupAffiliate(value); } catch { return null; }
}
