import {brandTagline,brandSiteName} from '../lib/brand-mark';
export function AboutContent({disclosure}:{description:string;disclosure:boolean}){
 return <article className="prose"><h1>Tentang Kami</h1><p><strong>OOTD — {brandTagline}</strong></p>
 <p>{brandSiteName} (OOTD) adalah platform kurasi modest fashion dan inspirasi gaya berpakaian sehari-hari. Wear Your Values. mengajak kita menemukan gaya yang selaras dengan nilai kehidupan, tanpa mengukur keimanan seseorang dari pakaiannya.</p>
 <h2>Temukan gaya yang sesuai dengan dirimu</h2><p>Kami menghadirkan pilihan busana muslim dan muslimah, hijab, modest fashion, sepatu, tas, serta aksesori dari berbagai marketplace. Jelajahi foto, detail, harga dan rekomendasi untuk menemukan pilihan yang sesuai dengan kebutuhan dan seleramu.</p>
 <h2>Inspirasi untuk setiap hari</h2><p>Melalui <a href="/journal">OOTD Journal</a>, kami berbagi inspirasi, ide padu padan dan panduan memilih fashion yang relevan dengan kehidupan sehari-hari.</p>
 <h2>Cara menggunakan OOTD</h2><p>Cari dan simpan produk favoritmu. OOTD bukan penjual langsung; pembelian, pembayaran, pengiriman dan pengembalian berlangsung melalui marketplace atau toko tujuan. Harga serta ketersediaan dapat berubah.</p>
 {disclosure&&<section><h2>Tautan afiliasi</h2><p>OOTD dapat menerima komisi dari pembelian melalui tautan afiliasi, tanpa biaya tambahan untukmu.</p></section>}
 </article>;
}
