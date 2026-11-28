import {PublicPage} from '../../components/public-page';
import {pageMeta} from '../../lib/seo';
export const metadata=pageMeta('/tentang','Tentang OOTD','Kenali cara OOTD memilih produk fashion dan menghubungkanmu dengan marketplace.');
export default function Page(){return <PublicPage><article className="prose"><h1>Tentang OOTD</h1><p>OOTD mengumpulkan pilihan fashion dari Shopee, TikTok Shop, dan Tokopedia. Di setiap produk, Anda dapat membaca alasan kurator memilihnya dan melihat kapan harga terakhir diperiksa.</p><h2>Cara menggunakan etalase</h2><p>Simpan produk yang Anda sukai, lalu lihat bagaimana item tersebut dipadukan dalam outfit set. Saat Anda memilih tombol marketplace, pembelian dan pembayaran berlangsung di toko tujuan.</p></article></PublicPage>;}
