import {infoHref} from '../lib/site-paths';
export function TermsContent(){
  return <article className="prose"><h1>Syarat Penggunaan</h1>
    <p>OOTD adalah situs kurasi dan rekomendasi produk fashion, bukan toko yang menerima pesanan atau pembayaran.</p>
    <h2>Informasi produk</h2><p>Harga, ketersediaan, varian, promosi, dan informasi lainnya dapat berubah. Periksa informasi terkini pada halaman produk di marketplace sebelum membeli.</p>
    <h2>Transaksi dan pengembalian</h2><p>Pembelian, pembayaran, pengiriman, garansi, pembatalan, pengembalian barang dan pengembalian dana mengikuti ketentuan penjual serta marketplace tempat transaksi dilakukan. OOTD tidak memproses pembayaran atau pengembalian dana.</p>
    <h2>Tautan eksternal dan afiliasi</h2><p>OOTD dapat menerima komisi dari pembelian yang memenuhi syarat melalui tautan afiliasi, tanpa biaya tambahan dari OOTD. Kebijakan dan syarat layanan pihak ketiga berlaku ketika Anda mengunjungi situs mereka.</p>
    <h2>Penggunaan situs</h2><p>Gunakan situs secara wajar, tanpa mengganggu layanan, mencoba mengakses area pengelola tanpa izin, atau menyalahgunakan konten dan hak pihak lain.</p>
    <p>Untuk koreksi informasi atau pertanyaan mengenai situs, buka halaman <a href={infoHref('kontak')}>Kontak</a>. Informasi penyimpanan data tersedia pada <a href={infoHref('kebijakan-privasi')}>Kebijakan Privasi</a>.</p>
  </article>;
}
export function ContactContent(){
  return <article className="prose"><h1>Kontak</h1>
    <h2>Masukan dan laporan situs</h2><p>Untuk melaporkan tautan rusak, kesalahan informasi produk, atau kendala penggunaan OOTD, gunakan kanal laporan proyek OOTD di GitHub.</p>
    <p><a href="https://github.com/ootd-webid/ootd/issues/new" target="_blank" rel="noopener noreferrer">Kirim laporan ke OOTD</a></p>
    <p>Laporan GitHub memerlukan akun dan dapat terlihat oleh publik. Jangan mencantumkan kata sandi, nomor pesanan, informasi pembayaran, atau data pribadi.</p>
    <h2>Bantuan pesanan</h2><p>Untuk pertanyaan stok, pengiriman, pembayaran, retur, atau refund, hubungi penjual atau pusat bantuan marketplace tempat Anda membeli produk.</p>
  </article>;
}
