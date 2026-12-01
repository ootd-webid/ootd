import {requireAdmin} from './auth';
export type CopyAction='copy_link'|'copy_caption'|'copy_caption_link'|'copy_public_link';
export const activityLabels:Record<string,string>={create:'Produk dibuat',photo:'Foto diunggah',video:'Video diunggah',edit:'Produk diperbarui',publish:'Produk ditayangkan',hide:'Produk disembunyikan',archive:'Produk diarsipkan',restore:'Produk dipulihkan',copy_link:'Link afiliasi disalin',copy_caption:'Caption disalin',copy_public_link:'Link OOTD disalin',copy_caption_link:'Caption & link afiliasi disalin',caption_generated:'Caption dibuat',photo_edit:'Foto diperbarui',photo_delete:'Foto dihapus',delete:'Produk dihapus'};
export async function recordCopy(productId:string,action:CopyAction):Promise<boolean>{
 try{const client=await requireAdmin();const result=await client.rpc('ootd_record_copy',{target_product:productId,copy_action:action});return !result.error;}catch{return false;}
}
