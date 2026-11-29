export function AboutContent({description,disclosure}:{description:string;disclosure:boolean}){
  return <article className="prose"><h1>Tentang OOTD</h1>
    <p>{description}</p>
    <p>OOTD mengumpulkan pilihan fashion dari Shopee, TikTok Shop, dan Tokopedia.</p>
    <h2>Cara menggunakan etalase</h2><p>Simpan produk yang Anda sukai, lalu lihat bagaimana item tersebut dipadukan dalam outfit set. Saat Anda memilih tombol marketplace, pembelian dan pembayaran berlangsung di toko tujuan.</p>
    {disclosure&&<section><h2>Tautan afiliasi</h2><p>Tautan di situs ini adalah tautan afiliasi. Kami bisa menerima komisi kecil dari pembelianmu, tanpa biaya tambahan untukmu.</p></section>}
  </article>;
}
