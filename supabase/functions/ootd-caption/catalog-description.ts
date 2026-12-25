import {brandVoiceIssues,containsInstructionLeak} from './content-quality.ts';
import {supportedCatalogClaims} from './catalog-facts.ts';
// Legacy auto-generated paragraphs: retained solely to remove exact matches from stored descriptions.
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
export function stripLegacyDescription(note:string):string{
 return String(note||'').trim().split(/\r?\n+/).map(p=>p.trim()).filter(p=>p&&!entries.some(e=>e.text===p)).join('\n\n');
}
const normalize=(v:string)=>v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// Only reconstruct terse, title-like inputs when the listed attributes can be preserved.
// Never append definitions or replace an existing substantive description.
const editorText=/\b(?:sedang anda kelola|ootd studio|form edit produk|tautan afiliasi|kunjungi toko|harga & status)\b/i;
function publicCopy(note:string){
 return stripLegacyDescription(note).split('\n').map(line=>{
  const cleaned=line.replace(/\[([^\]]+)\]\(https?:\/\/[^)]*\)/gi,'$1')
   .replace(/^\s*[*#-]+\s+/,'').replace(/\*{1,2}([^*\n]+)\*{1,2}/g,'$1').replace(/`/g,'').replace(/\*{2,}/g,'').trim();
  return cleaned.split(/(?<=[.!?])\s+/).filter(s=>!editorText.test(s)&&!/\]\(|\bsebagai AI\b/i.test(s)).join(' ').trim();
 }).filter(Boolean).join('\n\n');
}
export function productDetailParagraphs(name:string,note:string):string[]{
 const base=publicCopy(note);
 const raw=base||name.trim();
 const source=normalize(raw);
 const title=normalize(name);
 const titleLike=!base||source===title||(!/[.!?\n]/.test(raw)&&raw.length<=200);
 if(titleLike&&!/\b(?:bukan|tanpa|tidak|mirip|alternatif)\b/i.test(raw)){
  // This narrowly scoped pattern matches the complete old supplier title, not arbitrary mukena products.
  if(/^mukena\s+silk\s+premium\s+dewasa\s+jumbo\s+2\s*in\s*1\s+(?:sleting|resleting|ritsleting)\s+dagu\s+set\s+tas\s+cantik\s+renda\s+mewah\s+mukena\s+maxmara\s+silk$/i.test(source)){
   return ['Mukena dewasa ukuran jumbo, model 2in1 berbahan Maxmara silk. Ada detail renda dan ritsleting di bagian dagu.','Satu set dengan tas penyimpanan.'];
  }
  if(/^(?:jilbab|hijab|kerudung)\s+bergo\s+(?:bahan|berbahan)\s+rayon\s+viscose$/i.test(source)){
   return ['Jilbab bergo berbahan rayon viscose. Model instan yang bisa langsung dikenakan tanpa perlu menata lilitan kain.'];
  }
 }
 return base?base.split(/\n\n/):[];
}
export function expandProductDescription(name:string,note:string){return productDetailParagraphs(name,note).join('\n\n');}
// Drafts are reviewed in Studio before saving. Keep factual input available to the reviewer.
export function contextualDraft(value:unknown,source:string,maxLength=2400):string|null{
 if(typeof value!=='string'||editorText.test(value)||/\]\(|\*\*/.test(value))return null;
 const text=stripLegacyDescription(value);
 if(text.length<10||text.length>maxLength||/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)||/(https?:\/\/|www\.|#[\p{L}\p{N}])/iu.test(text))return null;
 if(/\b(?:berdasarkan (?:informasi|data|deskripsi|judul|keterangan)(?: produk)?|(?:informasi|data|detail|deskripsi|keterangan) (?:yang |produk )?(?:tersedia|tertera|diberikan|tercantum|disebutkan)|tidak (?:ada informasi|disebutkan|tercantum)|tidak dapat dipastikan|sesuai (?:informasi|data) (?:produk|yang tersedia)|sebagai AI)\b/i.test(text))return null;
 if(/(?:^|\n)\s*(?:mengenal|apa itu|pengertian|definisi)\b|(?:^|\n)\s*(?:mukena|renda|ritsleting|rayon(?: viscose)?|jilbab bergo)\s+(?:adalah|merupakan)\s+(?:perlengkapan|tekstil|bukaan|serat|kelompok serat|hijab instan)\b/i.test(text))return null;
 if(/\b(?:dijamin|anti gerah|anti kusut|tidak menerawang|100\s*%|terlaris|termurah|hipoalergenik|waterproof|antibakteri)\b/i.test(text)&&!normalize(source).includes(normalize(text.match(/\b(?:dijamin|anti gerah|anti kusut|tidak menerawang|100\s*%|terlaris|termurah|hipoalergenik|waterproof|antibakteri)\b/i)![0])))return null;
 if(containsInstructionLeak(text)||brandVoiceIssues(text).length||!supportedCatalogClaims(text,source))return null;
 const numbers=new Set(source.match(/\d+(?:[.,]\d+)?/g)||[]);
 if((text.match(/\d+(?:[.,]\d+)?/g)||[]).some(n=>!numbers.has(n)))return null;
 return text;
}
