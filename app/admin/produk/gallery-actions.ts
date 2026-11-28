'use server';
import { z } from 'zod';
import { updateTag,revalidatePath } from 'next/cache';
import { requireAdmin } from '../../../lib/admin-auth';
import { encodeProductPhoto,maxPhotoBytes } from '../../../lib/product-photo';

function refresh(id:string) {
  updateTag('storefront');
  revalidatePath('/');
  revalidatePath('/admin/produk/'+id);
}
export async function uploadPhoto(id:string, form:FormData) {
  const { sb } = await requireAdmin();
  const file = form.get('photo');
  if (!z.uuid().safeParse(id).success || !(file instanceof File) || file.size>maxPhotoBytes) return 'Pilih foto JPG, PNG, atau WebP hingga 5 MB.';
  const product = await sb.from('products').select('name').eq('id',id).is('deleted_at',null).maybeSingle();
  if (!product.data) return 'Produk tidak tersedia.';
  const gallery = await sb.from('product_images').select('position').eq('product_id',id).order('position');
  if (gallery.error) return 'Galeri gagal dimuat.';
  const slot = Array.from({length:6},(_,i)=>i).find(i=>gallery.data.every(photo=>photo.position!==i));
  if (slot===undefined) return 'Maksimal enam foto per produk.';
  let buffers:Buffer[];
  try { buffers=await encodeProductPhoto(Buffer.from(await file.arrayBuffer())); }
  catch { return 'Foto tidak dapat dibaca. Gunakan JPG, PNG, atau WebP hingga 5 MB.'; }
  const imageId=crypto.randomUUID();
  const prefix=id+'/'+imageId;
  const bucket=sb.storage.from('fashion-images');
  const uploaded:string[]=[];
  for (const [index,width] of [360,1080].entries()) {
    const path=prefix+'-'+width+'.webp';
    const result=await bucket.upload(path,buffers[index],{contentType:'image/webp'});
    if (result.error) {
      if (uploaded.length) await bucket.remove(uploaded);
      return 'Foto gagal diunggah. Coba lagi.';
    }
    uploaded.push(path);
  }
  const saved=await sb.from('product_images').insert({id:imageId,product_id:id,url:uploaded[1],position:slot,alt:product.data.name});
  if (saved.error) {
    if (saved.error.code && /^\d{5}$/.test(saved.error.code)) await bucket.remove(uploaded);
    return 'Foto gagal disimpan. Muat ulang galeri sebelum mencoba lagi.';
  }
  refresh(id);
  return '';
}
export async function reorderPhotos(id:string, previous:string[], ordered:string[]) {
  const { sb }=await requireAdmin();
  const ids=z.array(z.uuid()).min(1).max(6);
  if (!z.uuid().safeParse(id).success || !ids.safeParse(previous).success || !ids.safeParse(ordered).success) return 'Urutan tidak valid.';
  const result=await sb.rpc('reorder_product_images',{product:id,previous_ids:previous,ordered_ids:ordered});
  if (result.error) return 'Urutan gagal disimpan. Muat ulang galeri dan coba lagi.';
  refresh(id);
  return '';
}
