'use server';
import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '../../../lib/admin-auth';

export async function saveCategory(form: FormData) {
  const { sb } = await requireAdmin();
  const input = z.object({
    id: z.union([z.uuid(), z.literal('')]),
    name: z.string().trim().min(1).max(100),
    position: z.string().regex(/^\d{1,9}$/).transform(Number),
  }).safeParse(Object.fromEntries(form));
  if (!input.success) redirect('/admin/kategori?hasil=input');
  const { id, name, position } = input.data;
  const values = { name, position, is_visible: form.get('visible') === 'on' };
  const slug = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kategori';
  const result = id
    ? await sb.from('categories').update(values).eq('id', id).select('id').single()
    : await sb.from('categories').insert({ ...values, slug: slug + '-' + crypto.randomUUID().slice(0,8) });
  if (result.error) redirect('/admin/kategori?hasil=gagal');
  updateTag('storefront');
  revalidatePath('/');
  revalidatePath('/admin/kategori');
  redirect('/admin/kategori?hasil=tersimpan');
}

export async function moveCategory(previous:string[], ordered:string[]) {
  const { sb }=await requireAdmin();
  const ids=z.array(z.uuid()).min(1).max(1000);
  if (!ids.safeParse(previous).success || !ids.safeParse(ordered).success) return 'Urutan tidak valid.';
  const result=await sb.rpc('reorder_categories',{previous_ids:previous,ordered_ids:ordered});
  if (result.error) return 'Daftar berubah atau gagal disimpan. Muat ulang untuk mencoba lagi.';
  updateTag('storefront');
  revalidatePath('/');
  revalidatePath('/admin/kategori');
  return 'Urutan kategori disimpan.';
}
