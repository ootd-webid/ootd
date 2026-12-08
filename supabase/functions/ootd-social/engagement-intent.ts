// Review-only labels. Intent never grants permission to send.
export type ReviewIntent='sensitive'|'complaint'|'product_link'|'product_detail'|'order'|'other';
export function reviewIntent(raw:unknown):ReviewIntent{
 const text=typeof raw==='string'?raw.normalize('NFKC').trim().slice(0,1000):'';
 if(!text||/https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\d[\s-]*){7,}|\b(?:alamat|rekening|password|otp|pin|nomor hp|nik|ktp|whatsapp|nomor telepon)\b/i.test(text))return 'sensitive';
 if(/\b(?:refund|komplain|keluhan|penipuan|penipu|scam|kecewa|rusak|barang salah|belum sampai|retur|pengembalian)\b/i.test(text))return 'complaint';
 if(/\b(?:link|tautan)\b/i.test(text))return 'product_link';
 if(/\b(?:harga|berapa|ukuran|size|stok|ready|bahan|warna|tersedia|ongkir|muat)\b/i.test(text))return 'product_detail';
 if(/\b(?:beli|order|pesan|checkout|kiriman|pengiriman|res i|resi|paket)\b/i.test(text))return 'order';
 return 'other';
}
export const intentLabels:Record<ReviewIntent,string>={sensitive:'Konten perlu ditinjau di platform',complaint:'Keluhan atau pengembalian',product_link:'Permintaan link produk',product_detail:'Pertanyaan detail produk',order:'Pembelian atau pengiriman',other:'Perlu tinjauan admin'};
export const intentActions:Record<ReviewIntent,string>={sensitive:'Buka Inbox resmi; jangan meminta data pribadi.',complaint:'Tinjau keluhan secara manual dan arahkan ke kanal resmi marketplace bila sesuai.',product_link:'Cocokkan nama produk di katalog aktif sebelum memberikan link.',product_detail:'Periksa informasi terbaru di halaman marketplace; jangan menebak harga, ukuran atau stok.',order:'Arahkan pelanggan ke transaksi dan bantuan resmi marketplace.',other:'Tinjau konteks sebelum membalas.'};
