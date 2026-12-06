# Pencarian etalase

Pengunjung dapat mengetik nama atau deskripsi. Kirim deskripsi dengan tombol Cari atau Enter. Satu ikon kamera membuka pemilih gambar bawaan browser/perangkat tanpa atribut capture, sehingga pengguna dapat mengambil foto atau memilih foto yang sudah ada sesuai opsi sistem operasi. Tidak ada tombol galeri terpisah. Foto dapat disertai deskripsi opsional. Pencarian biasa tetap tersedia jika layanan pencarian deskripsi sedang sibuk. Harga maksimum eksplisit seperti “di bawah Rp300 ribu” diperiksa dari data katalog.

## Peluncuran

1. Terapkan migrasi baru sekali pada proyek OOTD dan deploy Supabase Edge Function `ootd-search` dari repo. Fungsi memakai secret Gemini dan Supabase yang sudah tersedia di backend.
2. Monitor job `ootd-search-index`. Setiap dua menit ia mencoba memproses satu produk. Foto katalog dikonversi sementara ke JPEG untuk indeks, tanpa menulis ulang aslinya. Query pengunjung menghasilkan satu embedding 768 dimensi. Vector hasil indeks berada di schema privat. Foto pengunjung diperkecil dan dikirim setelah pengguna mengonfirmasi pilihan gambar dari kamera atau galeri. Info penggunaan data dicantumkan di Kebijakan Privasi; OOTD tidak menyimpan foto pengunjung.
3. Pencarian deskripsi otomatis muncul setelah ada data indeks. Pencarian foto default nonaktif untuk peninjauan pemberitahuan penggunaan data Google dan pengecekan kualitas hasil. Setelah peninjauan, pemilik dapat menjalankan `update ootd_search_private.settings set photo_enabled=true where singleton`. Kembalikan ke `false` untuk mematikan foto. Uji dengan akun dan data katalog yang berwenang.
4. Sesuaikan `text_day`, `photo_day`, dan `index_day` dengan sisa kapasitas proyek Gemini di AI Studio. Angka ini adalah anggaran aplikasi, bukan pembacaan token Google. Foto pindah ke pesan ramai pada 80% anggaran harian atau saat batas menit/provider tercapai. Hari mengikuti waktu Pacific seperti kuota Gemini. Pembatasan foto terpisah dari deskripsi. Gemini dapat menerapkan batas gabungan di tingkat proyek.

Teks dan foto hanya memberi peringkat produk aktif yang masih terlihat. Validasi harga, kategori, dan kecocokan gambar dengan sampel katalog sebelum menambah trafik. Status layanan dapat diperiksa lewat endpoint `/functions/v1/ootd-search/status` dari etalase.
