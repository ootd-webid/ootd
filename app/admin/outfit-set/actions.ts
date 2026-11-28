'use server';
import {requireAdmin} from '../../../lib/admin-auth';
import {z} from 'zod';
import {updateTag,revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import sharp from 'sharp';
import {customCoverId,coverPath,validCoverFile,MAX_COVER_BYTES} from '../../../lib/outfit-cover';

export async function saveLook(_state:string,form:FormData):Promise<string>{
  const {sb}=await requireAdmin();
  const schema=z.object({id:z.uuid().or(z.literal('')),title:z.string().trim().min(1).max(150),description:z.string().trim().max(1500),status:z.enum(['draft','active','hidden']),items:z.array(z.uuid()).min(2).max(50),cover:z.uuid().or(z.literal('')),cover_mode:z.enum(['product','custom'])});
  const input=schema.safeParse({...Object.fromEntries(form),items:form.getAll('items')});
  if(!input.success)return 'Isi judul dan pilih minimal dua produk.';
  const v=input.data;
  if(new Set(v.items).size!==v.items.length)return 'Produk tidak boleh duplikat.';
  const items=[];
  for(const product of v.items){
    const x=form.get('x-'+product),y=form.get('y-'+product);
    const coord=z.coerce.number().min(0).max(100);
    if((!x)!==(!y)||(x&&(!coord.safeParse(x).success||!coord.safeParse(y).success)))return 'Periksa posisi titik pada foto.';
    items.push({product_id:product,x:x?Number(x):null,y:y?Number(y):null});
  }
  let custom:string|null=null;
  let uploaded:string|null=null;
  const bucket=sb.storage.from('fashion-images');
  if(v.cover_mode==='custom'){
    const file=form.get('cover_file');
    if(file instanceof File && file.size>0){
      if(!validCoverFile(file))return 'Gunakan JPG, PNG atau WebP maksimal 5 MB.';
      let image:Buffer;
      try{
        const source=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:25000000,failOn:'error'});
        const meta=await source.metadata();
        if(!['jpeg','png','webp'].includes(meta.format??'')||(meta.pages??1)>1)return 'Format foto tidak didukung.';
        image=await source.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer();
        if(image.length>MAX_COVER_BYTES)return 'Foto hasil konversi terlalu besar.';
      }catch{return 'Foto rusak atau terlalu besar. Pilih foto lain.';}
      custom=crypto.randomUUID();
      const result=await bucket.upload(coverPath(custom),image,{contentType:'image/webp',upsert:false});
      if(result.error)return 'Foto gagal diunggah. Coba lagi.';
      uploaded=custom;
    }else if(v.id){
      const current=await sb.from('outfit_sets').select('cover_url').eq('id',v.id).maybeSingle();
      custom=customCoverId(current.data?.cover_url);
    }
    if(!custom)return 'Pilih foto sampul sendiri.';
  }else if(!v.cover)return 'Pilih foto produk sebagai sampul.';
  const result=await sb.rpc('save_outfit_editor',{set_id:v.id||null,set_title:v.title,set_description:v.description,set_status:v.status,image_id:custom?null:v.cover,items,custom_cover:custom});
  if(result.error){
    // Only remove a newly uploaded file when the database confirms it is not referenced.
    if(uploaded){
      const check=await sb.from('outfit_sets').select('id').eq('cover_url','/sampul/'+uploaded).limit(1);
      if(!check.error&&!check.data.length)await bucket.remove([coverPath(uploaded)]);
    }
    return 'Set gagal disimpan. Periksa foto dan produk pilihan.';
  }
  updateTag('storefront');
  revalidatePath('/admin/outfit-set');
  redirect('/admin/outfit-set?hasil=tersimpan');
}
