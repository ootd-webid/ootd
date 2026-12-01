export function productHref(slug:string){return '/?produk='+encodeURIComponent(slug);}
export function outfitHref(slug:string){return '/?outfit='+encodeURIComponent(slug);}
export function infoHref(page:'tentang'|'kebijakan-privasi'|'syarat-penggunaan'|'kontak'){return '/?halaman='+page;}
