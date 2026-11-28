import {PasswordForm} from './password';
import {requireAdmin} from '../../../lib/admin-auth';
import {parseStorefrontSettings} from '../../../lib/storefront-config';
import {updateTag,revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
async function save(form:FormData){
  'use server';
  const {sb}=await requireAdmin();const title=String(form.get('title')??'').trim(),description=String(form.get('description')??'').trim();
  if(!title||!description||title.length>120||description.length>500)redirect('/admin/pengaturan?hasil=input');
  const result=await sb.from('settings').upsert([{key:'hero_title',value:title},{key:'hero_description',value:description},{key:'affiliate_disclosure',value:form.has('disclosure')}],{onConflict:'key'});
  if(result.error)redirect('/admin/pengaturan?hasil=gagal');updateTag('storefront');revalidatePath('/');redirect('/admin/pengaturan?hasil=tersimpan');
}
export default async function Page({searchParams}:{searchParams:Promise<{hasil?:string}>}){
  const {sb}=await requireAdmin();const rows=await sb.from('settings').select('key,value').in('key',['hero_title','hero_description','affiliate_disclosure']);if(rows.error)throw Error('Pengaturan gagal dimuat.');
  const data=parseStorefrontSettings(rows.data);const {hasil}=await searchParams;
  return <><h1>Pengaturan</h1><form className="product-form panel" action={save}><h2>Beranda etalase</h2><label>Judul utama<input name="title" required maxLength={120} defaultValue={data.title}/></label><label>Paragraf pembuka<textarea name="description" required maxLength={500} defaultValue={data.description}/></label><label className="check"><input type="checkbox" name="disclosure" defaultChecked={data.disclosure}/>Tampilkan catatan afiliasi di footer</label><button className="btn">Simpan pengaturan</button>{hasil&&<p role="status">{hasil==='tersimpan'?'Pengaturan disimpan.':'Gagal menyimpan. Periksa isian dan coba lagi.'}</p>}</form><section className="panel"><h2>Data klik</h2><a className="btn alt" href="/admin/pengaturan/ekspor">Unduh CSV 90 hari</a></section><PasswordForm/></>;
}
