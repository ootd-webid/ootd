// General definitions, not independently verified product specifications.
// Source notes: CFDA Fiber Guide: Rayon; RRI Mengenal Bergo; standard fashion terminology.
const entries: {pattern:RegExp; text:string; group?:string}[]=[
 {pattern:/\b(?:rayon\s+viscose|viscose\s+rayon|viscose|viskosa)\b/i,group:'rayon',text:'Rayon viscose adalah serat tekstil hasil regenerasi selulosa, umumnya dari pulp kayu. Karakter kain yang dihasilkan dapat berbeda menurut komposisi campuran, konstruksi benang, dan proses finishing.'},
 {pattern:/\brayon\b/i,group:'rayon',text:'Rayon merupakan kelompok serat tekstil berbasis selulosa yang diregenerasi. Tekstur, ketebalan dan sifat jatuh kainnya bergantung pada jenis serat, campuran dan konstruksi kain.'},
 {pattern:/\bbergo\b/i,text:'Jilbab bergo merupakan hijab instan dengan bentuk yang sudah dijahit sehingga umumnya dapat langsung dikenakan tanpa perlu menata lilitan kain seperti pada kerudung biasa.'},
 {pattern:/\b(?:pashmina|pasmina)\b/i,text:'Pashmina dalam fashion hijab Indonesia biasanya merujuk pada kerudung berbentuk memanjang yang dapat ditata dengan berbagai gaya. Nama model ini tidak otomatis menunjukkan jenis serat kain.'},
 {pattern:/\bgamis\b/i,text:'Gamis adalah busana panjang terusan yang menutup tubuh hingga bagian bawah. Detail potongan, lebar rok dan bukaan depan dapat berbeda pada setiap model.'},
 {pattern:/\babaya\b/i,text:'Abaya adalah busana panjang dengan siluet yang umumnya longgar. Modelnya dapat memiliki bukaan depan atau berbentuk terusan, bergantung pada desain masing-masing.'},
 {pattern:/\bmukena\b/i,text:'Mukena merupakan perlengkapan busana salat bagi perempuan Muslim. Modelnya dapat berupa satu bagian atau atasan dan bawahan terpisah; susunan paket mengikuti rincian produk.'},
 {pattern:/\b(?:kulot|palazzo)\b/i,text:'Celana kulot dan palazzo dikenal dengan potongan kaki yang melebar. Panjang celana dan lebar bukaan kaki dapat berbeda menurut model.'},
 {pattern:/\b(?:highwaist|high\s*waist|high-waist)\b/i,text:'High waist berarti potongan pinggang yang dirancang lebih tinggi daripada model pinggang rendah. Posisi pasnya bergantung pada ukuran tubuh dan pola pakaian.'},
 {pattern:/\bpayet\b/i,text:'Payet adalah ornamen dekoratif kecil yang digunakan untuk memberi detail pada permukaan busana. Bentuk, warna dan susunannya memengaruhi tampilan hiasan.'},
 {pattern:/\brenda\b/i,text:'Renda adalah tekstil dekoratif dengan pola terbuka yang sering digunakan sebagai aksen pada tepi atau bagian tertentu dari busana.'},
 {pattern:/\bbrokat\b/i,text:'Brokat merujuk pada kain bermotif dekoratif; dalam perdagangan fashion, istilah ini juga digunakan untuk beberapa jenis kain berornamen. Komposisi seratnya tidak dapat ditentukan dari nama brokat saja.'},
 {pattern:/\bjersey\b/i,text:'Jersey merupakan jenis konstruksi kain rajut. Tingkat kelenturan, ketebalan dan teksturnya bergantung pada benang serta struktur rajut yang digunakan.'},
 {pattern:/\b(?:katun|cotton)\b/i,text:'Katun atau cotton berasal dari serat kapas. Istilah katun pada nama kain tidak selalu berarti komposisi kapas seratus persen; komposisi mengikuti spesifikasi produk.'},
 {pattern:/\bsatin\b/i,text:'Satin merupakan jenis struktur tenun yang dikenal karena tampilan permukaannya relatif halus dan berkilau. Satin dapat dibuat dari berbagai serat, sehingga bukan nama komposisi bahan tunggal.'},
 {pattern:/\b(?:resleting|ritsleting|sleting|zipper)\b/i,text:'Ritsleting adalah bukaan dengan mekanisme pengait yang dapat dibuka dan ditutup. Posisi serta fungsinya mengikuti desain produk.'}
];
export function productDetailParagraphs(name:string,note:string,maxLength=3000):string[]{
 const base=String(note||'').trim();
 const paragraphs=base?base.split(/\r?\n+/).map(s=>s.trim()).filter(Boolean):[];
 const source=name+' '+base;
 const selected=new Set<string>(entries.filter(entry=>base.includes(entry.text)).map(entry=>entry.group||entry.text));let length=base.length;
 for(const entry of entries){
  if(selected.size>=3)break;
  if(!entry.pattern.test(source)||base.includes(entry.text)||selected.has(entry.group||entry.text))continue;
  // Do not introduce a material/model in the context of a stated exclusion or uncertain comparison.
  const match=source.match(entry.pattern);
  if(match&&/\b(?:bukan|tanpa|tidak|mirip|seperti|alternatif)\b[^.!?\n]{0,30}$/i.test(source.slice(0,match.index)))continue;
  if(length+2+entry.text.length>maxLength)continue;
  paragraphs.push(entry.text);length+=2+entry.text.length;selected.add(entry.group||entry.text);
  if(selected.size>=3)break;
 }
 return paragraphs;
}
export function expandProductDescription(name:string,note:string){return productDetailParagraphs(name,note).join('\n\n');}
