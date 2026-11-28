export const staticMode=process.env.NEXT_PUBLIC_OOTD_STATIC==='1';
const edge=process.env.NEXT_PUBLIC_OOTD_EDGE_URL||'';
export function productHref(slug:string){return staticMode?'/?produk='+encodeURIComponent(slug):'/produk/'+encodeURIComponent(slug);}
export function outfitHref(slug:string){return staticMode?'/?outfit='+encodeURIComponent(slug):'/outfit/'+encodeURIComponent(slug);}
export function infoHref(page:'tentang'|'kebijakan-privasi'){return staticMode?'/?halaman='+page:'/'+page;}
export function imageHref(path:string){
  if(!staticMode)return path;
  return edge?edge+path:'';
}
export function purchaseHref(slug:string,source:string|null){
  const path='/go/'+encodeURIComponent(slug)+(source?'?src='+encodeURIComponent(source):'');
  return staticMode?(edge?edge+path:''):path;
}
export function visitHref(source:string|null){
  const path='/api/kunjungan'+(source?'?src='+encodeURIComponent(source):'');
  return staticMode?(edge?edge+path:''):path;
}
