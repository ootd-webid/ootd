import type {Product} from './catalog-types';
import {cleanDescription} from '../supabase/functions/ootd-caption/clean-description';
import {productDetailParagraphs} from '../supabase/functions/ootd-caption/catalog-description';
export {productDetailParagraphs};
export const site='https://ootd.web.id';
export const validSlug=(s:string)=>/^[a-z0-9][a-z0-9-]{0,240}$/.test(s);
export const htmlEscape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export const productUrl=(slug:string)=>site+'/?produk='+encodeURIComponent(slug);
export const jsonScript=(value:unknown)=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
export function photoUrl(id:string){return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)?site+'/thumb/'+id.toLowerCase():'';}
export function photoAlt(pick:Pick<Product,'name'>,alt?:string,index=0){const label=alt?.replace(/^Visual AI:\s*/i,'').trim();return label&&!/^(?:foto|image|gambar)(?:\s+\d+)?$/i.test(label)?label:pick.name+(index?' — foto '+(index+1):'');}
export function productDescription(p:Pick<Product,'name'|'note'>){
 const note=cleanDescription(productDetailParagraphs(p.name,p.note).join(' ')).replace(/\s+/g,' ').trim();
 const prefix='Lihat '+p.name.trim()+': ';
 const suffix=' Cek foto dan harga di OOTD.';
 if(!note)return ('Lihat detail, foto, dan harga '+p.name.trim()+' di OOTD.').slice(0,160);
 const available=160-prefix.length-suffix.length;
 if(available<20)return (note+' '+suffix.trim()).slice(0,160);
 const clipped=note.length>available?note.slice(0,available+1).replace(/\s+\S*$/,'').trim()||note.slice(0,available):note;
 return (prefix+clipped.replace(/[.]+$/,'')+'.'+suffix).slice(0,160);
}
export function sameCategoryProducts(p:Product,products:Product[],limit=6){return products.filter(x=>x.id!==p.id&&x.category_id===p.category_id&&['active','soldout'].includes(x.status)&&validSlug(x.slug)).slice(0,limit);}

/** Editorial descriptions for known public categories, not claims about individual products. */
const categoryDescriptions:Readonly<Record<string,string>>={
 'busana-muslim':'Jelajahi pilihan busana Muslim dan Muslimah di OOTD untuk inspirasi berpakaian sehari-hari hingga acara keluarga. Lihat model, foto, dan detail tiap produk.',
 hijab:'Temukan inspirasi hijab untuk melengkapi gaya sehari-hari. Bandingkan model, pilihan warna, ukuran, dan detail bahan yang tercantum pada setiap produk OOTD.',
 atasan:'Cari inspirasi atasan untuk dipadukan dengan rok atau celana pilihanmu. Jelajahi model, foto, detail produk, dan harga di etalase OOTD.',
 bawahan:'Jelajahi rekomendasi bawahan untuk melengkapi padu padanmu. Lihat model rok atau celana, foto, ukuran yang tersedia, dan detail produk di OOTD.',
 dress:'Temukan inspirasi dress untuk gaya sehari-hari dan berbagai agenda. Bandingkan potongan, detail model, foto, dan harga produk di OOTD.',
 setelan:'Jelajahi inspirasi setelan untuk padu padan yang selaras. Lihat model, rincian tiap set, foto, dan harga produk yang ditampilkan di OOTD.',
 outer:'Temukan inspirasi outer untuk melengkapi outfit berlapis. Bandingkan model, foto, dan rincian produk yang tersedia di etalase OOTD.',
 tas:'Cari inspirasi tas untuk melengkapi outfit dan kebutuhan bawaanmu. Lihat model, foto, rincian produk, serta harga di etalase OOTD.',
 sepatu:'Jelajahi inspirasi alas kaki untuk melengkapi gaya berpakaianmu. Lihat model, foto, detail ukuran, dan harga produk yang ditampilkan di OOTD.',
 aksesoris:'Temukan inspirasi aksesori untuk memberi sentuhan pada outfit pilihanmu. Bandingkan model, foto, detail, dan harga produk di OOTD.',
 lainnya:'Jelajahi pilihan produk fashion lainnya di OOTD. Lihat foto, rincian model, dan harga sebelum membuka halaman produk di marketplace.',
};
export function categoryDescription(category:{slug:string;name:string}){
 return (Object.hasOwn(categoryDescriptions,category.slug)?categoryDescriptions[category.slug]:'Jelajahi rekomendasi '+category.name+' di OOTD. Lihat foto, detail, dan harga produk untuk menemukan inspirasi gaya pilihanmu.').slice(0,160);
}
