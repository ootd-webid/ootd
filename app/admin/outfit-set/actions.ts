'use server';
import {requireAdmin} from '../../../lib/admin-auth';
import {z} from 'zod';
import {updateTag,revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
export async function saveLook(_state:string,form:FormData){
  const {sb}=await requireAdmin();
  const ids=form.getAll('items');const schema=z.object({id:z.uuid().or(z.literal('')),title:z.string().trim().min(1).max(150),description:z.string().trim().max(1500),status:z.enum(['draft','active','hidden']),items:z.array(z.uuid()).min(2).max(50),cover:z.uuid()});
  const input=schema.safeParse({...Object.fromEntries(form),items:ids});if(!input.success)return 'Isi judul, pilih sampul dan minimal dua produk.';
  const v=input.data;const items=[];
  for(const product of v.items){const x=form.get('x-'+product),y=form.get('y-'+product);const coord=z.coerce.number().min(0).max(100);if((!x)!==(!y)||(x&&(!coord.safeParse(x).success||!coord.safeParse(y).success)))return 'Periksa posisi titik pada foto.';items.push({product_id:product,x:x?Number(x):null,y:y?Number(y):null});}
  const result=await sb.rpc('save_outfit_editor',{set_id:v.id||null,set_title:v.title,set_description:v.description,set_status:v.status,image_id:v.cover,items,custom_cover:null});
  if(result.error)return 'Set gagal disimpan. Periksa foto dan produk pilihan.';
  updateTag('storefront');revalidatePath('/admin/outfit-set');redirect('/admin/outfit-set?hasil=tersimpan');
}
