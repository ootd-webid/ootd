'use server';
import { redirect } from 'next/navigation';
import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import { productInput } from '../../../lib/product-input';
import { requireAdmin } from '../../../lib/admin-auth';

export async function saveProduct(_state: string, form: FormData): Promise<string> {
  const { sb } = await requireAdmin();
  const input = productInput.safeParse(Object.fromEntries(form));
  if (!input.success) return 'Periksa nama, kategori, harga, dan tautan HTTPS sesuai marketplace.';
  const id = form.get('id');
  if (id && !z.uuid().safeParse(id).success) return 'Produk tidak valid.';
  const values = input.data;
  const slug = values.name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'produk';
  const result = id
    ? await sb.from('products').update(values).eq('id',String(id)).is('deleted_at',null).select('id').single()
    : await sb.from('products').insert({ ...values, slug: slug + '-' + crypto.randomUUID().slice(0,8), price_checked_at: new Date().toISOString() }).select('id').single();
  if (result.error) return 'Produk gagal disimpan. Periksa kategori dan coba lagi.';
  updateTag('storefront');
  revalidatePath('/');
  revalidatePath('/admin/produk');
  redirect(id?'/admin/produk?hasil=tersimpan':'/admin/produk/'+result.data!.id+'?hasil=baru');
}

export async function changeProducts(_state: string, form: FormData): Promise<string> {
  const { sb } = await requireAdmin();
  const ids = z.array(z.uuid()).min(1).max(100).safeParse(form.getAll('product'));
  if (!ids.success) return 'Pilih 1 sampai 100 produk.';
  const action = form.get('action');
  const now = new Date();
  const changes: Record<string,unknown> = {};
  switch (action) {
    case 'trash':
      if (form.get('confirm') !== 'on') return 'Konfirmasikan penghapusan terlebih dahulu.';
      changes.deleted_at = now.toISOString();
      break;
    case 'restore': changes.deleted_at = null; changes.status = 'hidden'; break;
    case 'check': changes.price_checked_at = now.toISOString(); break;
    case 'active': case 'hidden': changes.status = action; break;
    case 'category':
      if (!z.uuid().safeParse(form.get('category')).success) return 'Pilih kategori tujuan.';
      changes.category_id = form.get('category');
      break;
    default: return 'Pilih tindakan.';
  }
  const query = sb.from('products').update(changes).in('id',ids.data);
  const result = await (action === 'restore'
    ? query.gte('deleted_at',new Date(now.getTime()-30*86400000).toISOString())
    : query.is('deleted_at',null)).select('id');
  if (result.error) return 'Perubahan gagal disimpan. Muat ulang dan coba lagi.';
  updateTag('storefront');
  revalidatePath('/');
  revalidatePath('/admin/produk');
  return result.data.length + ' produk diperbarui.';
}
