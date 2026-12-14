import {useState} from 'react';
import {trafficOptOut,setTrafficOptOut} from '../lib/public-edge';
import {infoHref} from '../lib/site-paths';
export function TermsContent(){
  return <article className="prose"><h1>Syarat Penggunaan</h1>
    <p>OOTD adalah situs kurasi dan rekomendasi produk fashion, bukan toko yang menerima pesanan atau pembayaran.</p>
    <h2>Informasi produk</h2><p>Harga, ketersediaan, varian, promosi, dan informasi lainnya dapat berubah. Periksa informasi terkini pada halaman produk di marketplace sebelum membeli.</p>
    <h2>Visual dan kurasi produk</h2><p>Sebagian foto produk dapat ditata atau disunting dengan bantuan kecerdasan buatan untuk ilustrasi etalase. Foto sumber dapat dilihat dalam galeri jika tersedia. Deskripsi dapat dibantu teknologi yang sama, termasuk penjelasan bahan dan model dalam konteks produk. Ilustrasi dan penjelasan umum bukan jaminan spesifikasi, komposisi, warna atau kualitas barang; periksa rincian resmi penjual sebelum membeli.</p><h2>Transaksi dan pengembalian</h2><p>Pembelian, pembayaran, pengiriman, garansi, pembatalan, pengembalian barang dan pengembalian dana mengikuti ketentuan penjual serta marketplace tempat transaksi dilakukan. OOTD tidak memproses pembayaran atau pengembalian dana.</p>
    <h2>Tautan eksternal dan afiliasi</h2><p>OOTD dapat menerima komisi dari pembelian yang memenuhi syarat melalui tautan afiliasi, tanpa biaya tambahan dari OOTD. Kebijakan dan syarat layanan pihak ketiga berlaku ketika Anda mengunjungi situs mereka.</p>
    <h2>Penggunaan situs</h2><p>Gunakan situs secara wajar, tanpa mengganggu layanan, mencoba mengakses area pengelola tanpa izin, atau menyalahgunakan konten dan hak pihak lain.</p>
    <p>Untuk koreksi informasi atau pertanyaan mengenai situs, buka halaman <a href={infoHref('kontak')}>Kontak</a>. Informasi penyimpanan data tersedia pada <a href={infoHref('kebijakan-privasi')}>Kebijakan Privasi</a>.</p>
  </article>;
}
export function ContactContent(){
  return <article className="prose"><h1>Kontak</h1>
    <h2>Hubungi kami</h2><p>Untuk pertanyaan, saran, koreksi informasi produk, laporan tautan rusak, atau kerja sama, hubungi email resmi OOTD.</p>
    <p><a href="mailto:ootd.web.id@gmail.com">ootd.web.id@gmail.com</a></p>
    <p><a className="btn" href="mailto:ootd.web.id@gmail.com">Kirim email</a></p>
    <h2>Bantuan pesanan</h2><p>Untuk pertanyaan stok, pengiriman, pembayaran, retur, atau refund, hubungi penjual atau pusat bantuan marketplace tempat kamu membeli produk.</p>
  </article>;
}

export function PrivacyContent(){
 const [disabled,setDisabled]=useState(trafficOptOut);
 return <article className="prose"><h1>Kebijakan privasi</h1>
 <p>OOTD menyimpan pilihan tema, favorit, dan koleksi pribadi yang Anda buat pada browser. Koleksi hanya tersimpan di perangkat ini, tidak dikirim ke server, dan dapat dihapus melalui Produk tersimpan. Katalog publik serta thumbnail disimpan sementara untuk mempercepat pemuatan.</p>
 <h2>Rekomendasi produk</h2><p>Urutan Untukmu, jika tersedia, menggunakan pilihan produk yang Anda simpan sebagai favorit di browser. Sistem tidak membuat riwayat penelusuran produk untuk rekomendasi ini. Hapus favorit untuk mengubah preferensi Anda. Fitur ini terpisah dari statistik penggunaan.</p><h2>Eksplorasi gaya dan penyimpanan lokal</h2><p>Preferensi Stylist, pilihan Suka atau Lewati pada Style Swipe, koleksi outfit, dan tanda produk yang sudah dimiliki disimpan secara lokal jika Anda menggunakannya. Data preferensi tersebut tidak dikirim untuk pemeringkatan ke server. Find My Match memproses foto referensi di perangkat, tanpa mengunggah atau menyimpan foto. Kolase dibuat dari foto katalog yang sudah tersedia. Anda dapat mereset preferensi pada Stylist dan Style Swipe, menghapus koleksi atau tanda kepemilikan, atau menghapus data situs melalui pengaturan browser. Jika Anda memilih berbagi outfit, aplikasi tujuan memiliki kebijakan privasinya sendiri.</p><h2>Statistik penggunaan</h2><p>OOTD menghitung tampilan etalase, tampilan halaman produk dan klik keluar menuju marketplace dalam bentuk agregat harian menurut produk dan kanal rujukan umum. Statistik aplikasi tidak menyimpan alamat IP, identitas pengunjung, URL rujukan lengkap, atau pengenal pelacakan lintas situs. Kanal rujukan dapat disimpan sementara pada tab browser selama 30 menit. Data agregat disimpan hingga satu tahun. Angka klik bukan bukti pembelian.</p>
 <label><input type="checkbox" checked={disabled} onChange={e=>{setDisabled(e.target.checked);setTrafficOptOut(e.target.checked);window.location.reload();}}/> Nonaktifkan statistik penggunaan di browser ini</label>
 <p>OOTD juga menghormati sinyal Do Not Track dan Global Privacy Control yang didukung browser. Pilihan ini tidak membatasi akses katalog.</p>
 <h2>Google Analytics</h2><p>OOTD menggunakan Google Tag Manager untuk memuat Google Analytics dan memahami penggunaan situs. Google Analytics dapat menggunakan cookie dan memproses informasi perangkat, halaman yang dikunjungi, serta sumber kunjungan sesuai kebijakan Google. Cloudflare Web Analytics mengukur waktu muat halaman publik. Tag Google dan Cloudflare mengikuti pilihan statistik serta sinyal Do Not Track dan Global Privacy Control pada browser. Perubahan pilihan statistik diterapkan dengan memuat ulang halaman.</p><p><a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Kebijakan privasi Google</a></p>
 <h2>Pencarian berdasarkan deskripsi</h2><p>Kata pencarian dapat diproses melalui layanan Google untuk mencocokkannya dengan katalog produk. Jangan masukkan data pribadi pada pencarian.</p>
 <h2>Layanan pihak ketiga</h2><p>Media dan layanan data menggunakan Supabase serta Cloudflare. Tautan pembelian mengarah ke marketplace; kebijakan privasi layanan tersebut berlaku di situs mereka.</p>
 <p>Pertanyaan privasi dapat dikirim melalui halaman <a href={infoHref('kontak')}>Kontak</a>.</p></article>;
}
