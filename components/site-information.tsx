import {useRef,useState,type FormEvent} from 'react';
import {contactMaxBytes,contactMaxFiles,contactAccept} from '../lib/contact-limits';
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
 const picker=useRef<HTMLInputElement>(null),[files,setFiles]=useState<File[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[success,setSuccess]=useState(false);
 const attach=(chosen:File[])=>{
  const next=[...files,...chosen];
  if(next.length>contactMaxFiles||next.reduce((n,f)=>n+f.size,0)>contactMaxBytes||next.some(f=>!['image/jpeg','image/png','image/webp','application/pdf'].includes(f.type))){setNotice('Lampirkan maksimal 3 foto atau PDF, total 5 MB.');return;}
  setFiles(next);setNotice('');
 };
 async function send(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;
  const form=e.currentTarget,data=new FormData(form);
  for(const file of files)data.append('attachment',file);
  setBusy(true);setNotice('');setSuccess(false);
  try{
   const response=await fetch('/api/contact',{method:'POST',body:data,signal:AbortSignal.timeout(25000)});
   const result=await response.json();
   if(!response.ok||result.sent!==true){setNotice(typeof result.message==='string'?result.message:'Pesan belum terkirim. Silakan coba lagi.');return;}
   form.reset();setFiles([]);setSuccess(true);setNotice('Pesan berhasil dikirim. Terima kasih!');
  }catch(error){setNotice(error instanceof Error&&error.name==='Error'&&error.message.startsWith('Pesan')?error.message:'Pesan belum terkirim. Silakan coba lagi.');}
  finally{setBusy(false);}
 }
 return <article className="prose contact-page"><h1>Kontak</h1><p>Hubungi OOTD untuk pertanyaan, saran, koreksi produk atau kerja sama.</p>
 <form className="contact-form" onSubmit={send}>
 <div className="contact-fields"><label>Nama<input name="name" autoComplete="name" required maxLength={100}/></label><label>Email pengirim<input type="email" name="email" autoComplete="email" required maxLength={254}/></label><label>Nomor WhatsApp (opsional)<input name="whatsapp" type="tel" autoComplete="tel" maxLength={25} placeholder="+62"/></label></div>
 <label>Pesan<textarea name="message" required minLength={5} maxLength={4000} rows={6} placeholder="Tulis pesanmu di sini…"/></label>
 <label className="contact-trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
 <div className="contact-attachments"><input ref={picker} type="file" accept={contactAccept} multiple hidden onChange={e=>{attach(Array.from(e.target.files??[]));e.target.value='';}}/><button className="chip contact-add" type="button" disabled={busy||files.length>=contactMaxFiles} onClick={()=>picker.current?.click()}><span aria-hidden="true">＋</span> Lampirkan file atau foto</button><small>JPG, PNG, WebP, PDF · maks. 3 file / 5 MB</small>{files.map((file,i)=><div className="contact-file" key={file.name+i}><span>{file.name}</span><button type="button" className="chip" aria-label={'Hapus '+file.name} disabled={busy} onClick={()=>setFiles(old=>old.filter((_,j)=>j!==i))}>×</button></div>)}</div>
 <p className="contact-consent">Data dan lampiran digunakan untuk menanggapi pesanmu. <a href={infoHref('kebijakan-privasi')}>Kebijakan privasi</a>.</p>
 <button type="submit" className="btn contact-send" disabled={busy}>{busy?'Mengirim…':'Kirim pesan'}</button>{notice&&<p className="contact-status" role={success?'status':'alert'}>{notice}</p>}
 </form><h2>Bantuan pesanan</h2><p>Untuk pertanyaan stok, pengiriman, pembayaran atau retur, hubungi penjual atau pusat bantuan marketplace tempat kamu membeli produk.</p></article>;
}

export function PrivacyContent(){
 const [disabled,setDisabled]=useState(trafficOptOut);
 return <article className="prose"><h1>Kebijakan privasi</h1>
 <p>OOTD menyimpan pilihan tema, favorit, dan koleksi pribadi yang Anda buat pada browser. Koleksi hanya tersimpan di perangkat ini, tidak dikirim ke server, dan dapat dihapus melalui Produk tersimpan. Katalog publik serta thumbnail disimpan sementara untuk mempercepat pemuatan.</p>
 <h2>Rekomendasi produk</h2><p>Urutan Untukmu, jika tersedia, menggunakan pilihan produk yang Anda simpan sebagai favorit di browser. Sistem tidak membuat riwayat penelusuran produk untuk rekomendasi ini. Hapus favorit untuk mengubah preferensi Anda. Fitur ini terpisah dari statistik penggunaan.</p><h2>Kontak</h2><p>Nama, email pengirim, nomor WhatsApp bila diisi, pesan dan lampiran dikirim melalui layanan email untuk menanggapi pertanyaan Anda. Jangan lampirkan kata sandi, data pembayaran atau dokumen identitas yang tidak diperlukan. Formulir dilindungi pembatasan pengiriman untuk mengurangi spam.</p><h2>Statistik penggunaan</h2><p>OOTD menghitung tampilan etalase, tampilan halaman produk dan klik keluar menuju marketplace dalam bentuk agregat harian menurut produk dan kanal rujukan umum. Statistik aplikasi tidak menyimpan alamat IP, identitas pengunjung, URL rujukan lengkap, atau pengenal pelacakan lintas situs. Kanal rujukan dapat disimpan sementara pada tab browser selama 30 menit. Data agregat disimpan hingga satu tahun. Angka klik bukan bukti pembelian.</p>
 <label><input type="checkbox" checked={disabled} onChange={e=>{setDisabled(e.target.checked);setTrafficOptOut(e.target.checked);window.location.reload();}}/> Nonaktifkan statistik penggunaan di browser ini</label>
 <p>OOTD juga menghormati sinyal Do Not Track dan Global Privacy Control yang didukung browser. Pilihan ini tidak membatasi akses katalog.</p>
 <h2>Google Analytics</h2><p>OOTD menggunakan Google Tag Manager untuk memuat Google Analytics dan memahami penggunaan situs. Google Analytics dapat menggunakan cookie dan memproses informasi perangkat, halaman yang dikunjungi, serta sumber kunjungan sesuai kebijakan Google. Cloudflare Web Analytics mengukur waktu muat halaman publik. Tag Google dan Cloudflare mengikuti pilihan statistik serta sinyal Do Not Track dan Global Privacy Control pada browser. Perubahan pilihan statistik diterapkan dengan memuat ulang halaman.</p><p><a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Kebijakan privasi Google</a></p>
 <h2>Pencarian berdasarkan deskripsi</h2><p>Kata pencarian dapat diproses melalui layanan Google untuk mencocokkannya dengan katalog produk. Jangan masukkan data pribadi pada pencarian.</p>
 <h2>Layanan pihak ketiga</h2><p>Media dan layanan data menggunakan Supabase serta Cloudflare. Tautan pembelian mengarah ke marketplace; kebijakan privasi layanan tersebut berlaku di situs mereka.</p>
 <p>Pertanyaan privasi dapat dikirim melalui halaman <a href={infoHref('kontak')}>Kontak</a>.</p></article>;
}
