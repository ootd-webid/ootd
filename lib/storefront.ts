import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { unstable_cache } from 'next/cache';
import { configured } from './supabase/config';
import { parseStorefrontSettings, storefrontDefaults } from './storefront-config';

type Category = { id: string; name: string; slug:string };
async function loadPublicStorefront() {
  if (!configured()) throw new Error('Public Supabase configuration missing');
  // Deliberately no auth cookies, user session or service-role key.
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const [settings, categories] = await Promise.all([
    sb.from('settings').select('key,value').in('key',['hero_title','hero_description','affiliate_disclosure']),
    sb.from('categories').select('id,name,slug').eq('is_visible',true).order('position').order('name'),
  ]);
  if (settings.error || categories.error) throw new Error('Public storefront data unavailable');
  return { ...parseStorefrontSettings(settings.data ?? []), categories: (categories.data ?? []) as Category[], failed: false };
}
const cachedStorefront = unstable_cache(loadPublicStorefront, ['ootd-public-storefront-v1'], { revalidate: 300, tags: ['storefront'] });
export async function getStorefront() {
  try { return await cachedStorefront(); }
  catch { return { ...storefrontDefaults, categories: [] as Category[], failed: true }; }
}
