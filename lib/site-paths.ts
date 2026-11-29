export const staticMode=process.env.NEXT_PUBLIC_OOTD_STATIC==='1';
export function productHref(slug:string){return staticMode?'/?produk='+encodeURIComponent(slug):'/produk/'+encodeURIComponent(slug);}
export function outfitHref(slug:string){return staticMode?'/?outfit='+encodeURIComponent(slug):'/outfit/'+encodeURIComponent(slug);}
export function infoHref(page:'tentang'|'kebijakan-privasi'|'syarat-penggunaan'|'kontak'){return staticMode?'/?halaman='+page:'/'+page;}
export function imageHref(path:string){
  if(!staticMode)return path;
  return '';
}
export function purchaseHref(slug:string,source:string|null){
  const path='/go/'+encodeURIComponent(slug)+(source?'?src='+encodeURIComponent(source):'');
  return staticMode?'':path;
}
export function visitHref(source:string|null){
  const path='/api/kunjungan'+(source?'?src='+encodeURIComponent(source):'');
  return staticMode?'':path;
}
