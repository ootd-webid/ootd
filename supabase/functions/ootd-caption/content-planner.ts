import {productKeywords,type CaptionProduct} from './ready-captions.ts';

export const plannerDurations=[15,20,25] as const;
export const plannerConcepts={story:'Storytelling',product:'Penjelasan produk',tips:'Fashion tips',relatable:'Relatable',selling:'Soft selling'} as const;
export const plannerEmotions={soft:'Soft selling',elegant:'Elegan & tenang',cheerful:'Ceria & ramah',energetic:'Semangat & energik',informative:'Informatif & meyakinkan',casual:'Kasual & relatable',curious:'Penasaran & antusias',warm:'Hangat & inspiratif',story:'Storytelling',playful:'Humor ringan'} as const;
export type PlannerOptions={duration:typeof plannerDurations[number];concept:keyof typeof plannerConcepts;emotion:keyof typeof plannerEmotions;variant:number};
export type PlannerProduct=CaptionProduct&{colors?:string[];sizes?:string[]};
export type ContentPlan=PlannerOptions&{version:1;productName:string;storyboard:string;video:string;narration:string;emotionPrompt:string;editing:string;provider:'groq'|'gemini'|'template';segments:string[]};
export function validatePlannerOptions(value:unknown):PlannerOptions|null{
 if(!value||typeof value!=='object')return null;
 const v=value as Record<string,unknown>;
 if(!plannerDurations.some(d=>d===v.duration)||typeof v.concept!=='string'||!Object.hasOwn(plannerConcepts,v.concept)||typeof v.emotion!=='string'||!Object.hasOwn(plannerEmotions,v.emotion)||typeof v.variant!=='number'||!Number.isSafeInteger(v.variant)||v.variant<0||v.variant>1_000_000)return null;
 return {duration:v.duration as PlannerOptions['duration'],concept:v.concept as PlannerOptions['concept'],emotion:v.emotion as PlannerOptions['emotion'],variant:v.variant};
}
export const plannerWordRange=(duration:PlannerOptions['duration']):[number,number]=>duration===15?[28,35]:duration===20?[38,46]:[48,58];
export const wordCount=(s:string)=>s.trim().split(/\s+/).filter(Boolean).length;
const directions:Record<PlannerOptions['emotion'],string>={
 soft:'Hangat, lembut dan persuasif. Turunkan nada di akhir kalimat, beri jeda pendek sebelum ajakan.',
 elegant:'Tenang, rendah, jernih dan berkelas. Artikulasi rapi, jeda berimbang, hindari nada berlebihan.',
 cheerful:'Ramah dan cerah, senyum terdengar alami. Naikkan nada ringan pada pembuka.',
 energetic:'Dinamis dan penuh semangat, artikulasi jelas. Hindari berteriak atau terburu-buru.',
 informative:'Tegas, jelas dan terukur. Tekankan nama atau detail yang dapat dibuktikan.',
 casual:'Seperti ngobrol dengan teman. Gunakan ritme alami dan jeda kecil.',
 curious:'Nada penasaran di pembuka, lalu antusias ringan saat mengungkap ide.',
 warm:'Empatik, hangat dan inspiratif. Penutup terasa mengundang tanpa mendesak.',
 story:'Narasi mengalir, mulai pelan lalu beri penekanan lembut pada titik cerita.',
 playful:'Luwes dan sedikit jenaka. Jeda setelah punchline, tanpa nada mengejek.'
};
export function plannerContext(product:PlannerProduct,options:PlannerOptions){
 const k=productKeywords(product),kind=k.type.toLowerCase();
 const label=k.label.replace(/\b(?:premium|nyaman|bahan|katun|rayon|sutra|terlaris|stok|rating)\b/gi,' ').replace(/\d+/g,' ').replace(/[.!?]+$/,'').trim().split(/\s+/).slice(0,6).join(' ')||k.type||'produk ini';
 const accessory=/peci|kopiah|songkok|tas|sepatu|sandal|jam|watch|bag|sneaker/i.test(kind);
 const wearable=!accessory;
 const framing=accessory?'Close-up bentuk, skala dan cara pemakaian aksesori; bila alas kaki gunakan framing kaki, bila tas/jam framing tangan.':'Tampak utuh pakaian, potongan, jatuh kain dan detail konstruksi.';
 const focus=wearable?'proporsi dan detail model': 'bentuk, ukuran visual dan detail model';
 const anchor=k.detail&&!/^bahan\b/i.test(k.detail)?('Detail model yang tercatat: '+k.detail+'.'):'Perhatikan bentuk dan detail yang tampak pada foto asli; jangan simpulkan bahan atau kenyamanan.';
 const category=/gamis|abaya|kaftan|jubah|dress|gaun/i.test(kind)?'dress':/hijab|pashmina|pasmina|bergo|khimar|jilbab|kerudung/i.test(kind)?'hijab':/mukena/i.test(kind)?'prayer':/peci|kopiah|songkok|koko|kurta|sarung/i.test(kind)?'men':/celana|kulot|rok|jeans|skirt|pants/i.test(kind)?'bottom':/tas|sepatu|sandal|jam|watch|bag|sneaker/i.test(kind)?'accessory':'other';
 return {label,kind,framing,focus,anchor,category,opening:creativeAngles[options.concept][options.variant%creativeAngles[options.concept].length]};
}
const creativeAngles={
 story:['Mulai dari kejadian sehari-hari yang spesifik.','Bikin penonton membayangkan satu momen sebelum berangkat.','Mulai dengan dilema kecil, beri solusi sederhana.'],
 product:['Mulai dari bentuk atau detail visual yang relevan.','Berikan sudut pandang tentang cara menilai model.','Tunjukkan hal yang patut dilihat sebelum memilih.'],
 tips:['Berikan trik padu padan yang langsung bisa dicoba.','Mulai dari pertanyaan styling lalu jawab.','Jelaskan pilihan warna atau proporsi.'],
 relatable:['Mulai dengan dilema berpakaian yang terasa nyata.','Ajukan pilihan A atau B yang dekat dengan penonton.','Gunakan humor ringan tentang bingung memilih outfit.'],
 selling:['Mulai dari kebutuhan atau selera, bukan promosi.','Ajak penonton melihat detail yang penting.','Bantu menentukan apakah model ini sesuai gaya mereka.']
};
type SpokenIdeas={hooks:string[];body:string[];extra:string[];close:string[]};
const spokenIdeas:Record<string,SpokenIdeas>={
 dress:{hooks:['Kalau dress sudah jadi pusat perhatian, hijabnya nggak harus ikut ramai.','Bingung mau pakai apa saat ada undangan?','Tim dress dengan hijab senada, atau suka sedikit kontras?'],body:['Coba jadikan dress ini titik awal, lalu pilih hijab polos.','Kalau pilih dress seperti ini, mulai dengan hijab dan tas yang simpel.','Lihat dulu bentuk dress ini secara utuh, baru tentukan warna hijab.'],extra:['Kalau mau suasana yang lebih kalem, pilih hijab dengan warna senada.','Untuk acara yang lebih formal, coba tas kecil dengan warna netral.','Kalau dress bermotif, coba ambil satu warna dari motifnya untuk pilihan hijab.'],close:['Kamu lebih suka yang senada atau kontras?','Simpan ide ini buat undangan berikutnya.','Kalau modelnya sesuai seleramu, cek detailnya dulu.']},
 hijab:{hooks:['Pilih hijab dulu, atau baju dulu?','Pernah bingung, bajunya sudah pas tapi hijabnya belum ketemu?','Satu pilihan hijab bisa mengubah suasana outfit.'],body:['Coba lihat model hijab ini dengan atasan polos sebagai pasangan.','Mulai dari bentuk hijab ini, lalu pilih warna atasan yang senada.','Biar lebih gampang, coba padukan model ini dengan warna netral dulu.'],extra:['Kalau ingin kontras, pilih satu warna lain sebagai aksen saja.','Lihat juga proporsi hijab saat dipadukan dengan kerah dan atasan.','Kalau atasannya bermotif, coba ambil salah satu warna motif sebagai warna hijab.'],close:['Kamu biasanya pilih warna senada atau kontras?','Simpan dulu buat ide padu padan besok.','Cek bentuk dan pilihan warnanya sebelum menentukan.']},
 prayer:{hooks:['Kalau memilih mukena, kamu biasanya lihat bagian apa dulu?','Lagi pilih mukena untuk kebutuhan ibadah?','Ada yang lebih suka mukena simpel, ada yang suka detail. Kamu tim mana?'],body:['Coba lihat bentuk mukena ini dulu, termasuk bagian kepala dan panjangnya.','Untuk memilih model ini, perhatikan bentuk dan ukuran yang tercantum di toko.','Lihat model mukena ini secara utuh sebelum membandingkan detailnya.'],extra:['Ukuran bisa jadi pertimbangan penting, jadi cek keterangan resmi penjual.','Kalau mau membandingkan pilihan, mulai dari bentuk yang sesuai kebiasaanmu.','Perhatikan juga model bagian kepala dan panjang yang tampak di foto, tanpa menebak ukuran.'],close:['Kamu lebih suka model polos atau berdetail?','Cek detail ukuran sebelum menentukan pilihan.','Simpan kalau sedang membandingkan model mukena.']},
 men:{hooks:['Buat Jumatan, kamu tim warna senada atau kontras?','Nggak harus banyak unsur buat menata busana yang rapi.','Kalau bingung padu padan, mulai dari satu bagian dulu.'],body:['Coba lihat model ini bersama busana berwarna netral agar paduannya sederhana.','Kalau pilih model ini, coba padukan dengan warna yang nggak saling berebut perhatian.','Lihat bentuknya dulu, lalu sesuaikan warna dengan busana yang sudah ada.'],extra:['Satu warna aksen saja sudah bisa memberi karakter pada paduan itu.','Untuk suasana berbeda, coba ganti warna pasangan tanpa menambah aksesori.','Kalau ada beberapa pilihan warna, bayangkan mana yang masuk dengan pakaian yang sudah ada.'],close:['Kamu tim warna gelap atau warna terang?','Simpan ide padu padan ini buat nanti.','Kalau sesuai selera, lihat detail modelnya dulu.']},
 bottom:{hooks:['Bawahan yang sama, enaknya dipasangkan dengan atasan apa?','Kalau atasannya sudah ramai, coba mulai dari bawahan yang sederhana.','Tim atasan dimasukkan atau dibiarkan keluar?'],body:['Lihat bentuk bawahan ini, lalu coba padukan dengan atasan polos.','Kalau memilih bawahan seperti ini, perhatikan proporsinya dengan panjang atasan.','Coba bayangkan model ini dengan atasan senada dan alas kaki sederhana.'],extra:['Untuk gaya yang berbeda, cukup ganti warna atau panjang atasan.','Kalau ingin kontras, pilih satu warna yang menjadi pusat perhatian.','Untuk melihat proporsi lebih jelas, bandingkan tampilan dengan atasan pendek dan atasan yang lebih panjang.'],close:['Kamu bakal paduin dengan atasan apa?','Simpan ide ini buat kombinasi berikutnya.','Cek detail ukuran sebelum memilih modelnya.']},
 accessory:{hooks:['Kadang yang mengubah suasana outfit cuma satu aksesori.','Aksesori harus selalu senada dengan baju? Nggak juga.','Kalau outfit sudah ramai, aksesori seperti apa yang kamu pilih?'],body:['Coba lihat bentuk model ini dengan outfit berwarna netral sebagai pasangan.','Perhatikan proporsi model ini, lalu bayangkan bagaimana dipadukan dengan busanamu.','Untuk menata model seperti ini, coba biarkan satu aksesori jadi pusat perhatian.'],extra:['Kalau mau variasi, coba padukan warna aksesori dengan salah satu warna outfit.','Untuk tampilan yang lebih sederhana, jangan tambahkan terlalu banyak aksen.','Coba lihat skala aksesori terhadap keseluruhan outfit, bukan hanya warnanya saat dilihat dari dekat.'],close:['Kamu suka aksesori senada atau kontras?','Simpan kalau lagi cari ide padu padan.','Lihat detail bentuknya sebelum menentukan pilihan.']},
 other:{hooks:['Kadang bingung mau pakai apa padahal lemari sudah penuh.','Kalau outfit terasa terlalu ramai, mulai dari satu model saja.','Coba pilih satu bagian outfit yang mau jadi pusat perhatian.'],body:['Lihat model ini dan bayangkan dengan pasangan warna netral dari lemari.','Kalau memilih model seperti ini, coba utamakan proporsi dengan pasangannya.','Coba mulai dari model ini, lalu pilih pasangan yang nggak terlalu ramai.'],extra:['Kalau mau suasana berbeda, ganti satu warna saja sebagai aksen.','Kamu juga bisa coba dua paduan warna sebelum memilih yang paling sesuai.','Kalau masih bingung, bayangkan pilihan untuk kegiatan siang dan suasana yang lebih formal.'],close:['Kamu bakal paduin dengan warna apa?','Simpan idenya buat outfit berikutnya.','Kalau sesuai selera, cek detail modelnya dulu.']}
};
function localNarration(product:PlannerProduct,o:PlannerOptions):string[]{
 const c=plannerContext(product,o),ideas=spokenIdeas[c.category];
 const [min,max]=plannerWordRange(o.duration);
 const options:string[][]=[];
 const seed=Array.from(product.id+'|'+product.name).reduce((n,ch)=>(n*31+ch.charCodeAt(0))>>>0,0)+o.variant;
 const conceptIndex=Object.keys(plannerConcepts).indexOf(o.concept);
 const emotionIndex=Object.keys(plannerEmotions).indexOf(o.emotion);
 const extras=['',...ideas.extra,...ideas.extra.flatMap((e,i)=>ideas.extra.filter((_,j)=>j!==i).map(other=>e+' '+other))];
 for(const hook of ideas.hooks)for(const body of ideas.body)for(const close of ideas.close)for(const extra of extras){
  const segments=[hook,body+(extra?' '+extra:''),close];
  const count=wordCount(segments.join(' '));
  if(count>=min&&count<=max)options.push(segments);
 }
 if(!options.length)throw Error('No duration-matched narration template');
 const preferred=options.filter(parts=>o.concept==='relatable'?parts[0].includes('?'):o.concept==='tips'?/coba|kalau|pilih/i.test(parts[0]):o.concept==='selling'?/cek|lihat|simpan/i.test(parts[2]):o.concept==='product'?/lihat|perhatikan/i.test(parts[1]):true);
 const pool=preferred.length?preferred:options;
 return pool[(seed+conceptIndex*17+emotionIndex*7)%pool.length];
}
export function validNarration(value:unknown,o:PlannerOptions):value is string[]{
 if(!Array.isArray(value)||value.length!==3||value.some(x=>typeof x!=='string'||x.length>280||!x.trim()))return false;
 const text=value.join(' '),[min,max]=plannerWordRange(o.duration);
 if(wordCount(text)<min||wordCount(text)>max||/\b(?:ada beberapa hal yang menarik untuk diperhatikan|kalau lagi cari inspirasi outfit|bayangkan sesuai gaya yang kamu sukai|coba lihat lagi)\b/i.test(text)||/https?:|www\.|#|[\[\]{}]|\d|\b(?:aku sudah pakai|aku pakai|saya pakai|aku coba|sudah coba|teradem|adem|sejuk|lembut|ringan|anti kusut|tidak menerawang|dijamin|stok|diskon|rating|terlaris|best seller|komisi|afiliasi|nyaman|bahan|katun|rayon|sutra|premium|waterproof)\b/i.test(text))return false;
 return true;
}
export function plannerAiPrompt(product:PlannerProduct,o:PlannerOptions){
 const c=plannerContext(product,o),[min,max]=plannerWordRange(o.duration);
 return 'Tulis voice-over video pendek fashion modest OOTD dalam bahasa Indonesia percakapan, '+min+'–'+max+' kata TOTAL. Posisi kreator: teman yang memberi ide styling dari referensi produk, bukan pembeli yang sudah mencoba. JSON saja {"segments":["hook","isi","penutup"]}. Konsep '+plannerConcepts[o.concept]+', emosi '+plannerEmotions[o.emotion]+', arah kreatif '+c.opening+' Variasi '+o.variant+'. Hook satu kalimat yang langsung mengangkat dilema, pertanyaan spesifik, kontras gaya atau tip; beri alasan untuk lanjut mendengarkan dalam dua detik pertama. Isi satu ide konkret yang bisa dipraktikkan, sesuai jenis produk '+JSON.stringify(c.kind)+', misalnya pasangan warna, bentuk atau momen pemakaian. Identitas referensi '+JSON.stringify(c.label)+'; boleh sebut singkat atau tidak jika jelas dari video, jangan baca nama katalog utuh. '+c.anchor+' Saran styling adalah opini, bukan klaim produk. Penutup maksimal satu: pertanyaan A/B yang relevan, simpan ide, cek detail, atau penutup natural tanpa CTA. Gunakan kalimat pendek, variasi panjang kalimat, jeda alami, kata percakapan seperti coba, kamu, nggak jika sesuai emosi; jangan berlebihan memakai slang. Hindari pembuka kosong, kalimat pengisi, pengulangan, bahasa iklan generik, sapaan panjang, dan ajakan berlebihan. Jangan mengarang karakteristik, bahan, harga, rating, stok, pengalaman pemakaian, angka, URL, hashtag atau klaim kualitas. Tiga bagian sinkron dengan adegan pembuka, detail, penutup; jangan tulis arahan suara dalam narasi. '+directions[o.emotion];
}
export function createContentPlan(product:PlannerProduct,o:PlannerOptions,ai?:unknown,aiProvider:'groq'|'gemini'='groq'):ContentPlan{
 const ctx=plannerContext(product,o),segments=validNarration(ai,o)?ai:localNarration(product,o);
 const narration=segments.join('\n\n'),provider=validNarration(ai,o)?aiProvider:'template';
 const framePlan=[
  '0–1,5 detik: opening, establishing shot sesuai referensi; perkenalkan siluet atau bentuk.',
  '1,5–3 detik: medium shot, sudut berbeda yang masih alami dan konsisten.',
  '3–4,5 detik: close-up detail fisik yang benar-benar tampak.',
  '4,5–6 detik: detail kedua atau gerakan kamera pelan; jangan inventaris detail yang tidak terlihat.',
  '6–8 detik: medium/full shot, tunjukkan cara pemakaian tanpa menambah aksesori sebagai bagian produk.',
  '8–10 detik: hero shot bersih, tahan sebentar untuk penutup.'
 ];
 const shared='Produk: '+ctx.label+'. Referensi wajib: foto asli penjual yang dilampirkan. Pertahankan warna, motif, tekstur, jahitan, bentuk, komponen dan proporsi. Jangan mengubah desain atau mengarang varian, bahan, detail, aksesori maupun isi paket. '+ctx.framing+' '+ctx.anchor+' Estetika editorial OOTD premium, modest, cahaya natural, gerak kamera stabil. Konsep '+plannerConcepts[o.concept]+', suasana '+plannerEmotions[o.emotion]+'. Semua wajah terlihat wajib tertutup emoji hati besar, buram/opaque, tanpa celah.';
 const shotStyles:Record<PlannerOptions['concept'],string[]>={story:['Opening seperti menemukan inspirasi di lemari, lalu reveal produk.','Mulai dari sudut ruang sederhana, bergerak ke produk.'],product:['Mulai dengan bentuk utuh, lalu fokus jahitan dan konstruksi yang terlihat.','Mulai dari detail khas, lalu reveal bentuk utuh.'],tips:['Tampilkan ide styling yang tidak mengubah produk.','Gunakan framing proporsi dan perpaduan warna netral.'],relatable:['Nuansa bersiap untuk kegiatan sehari-hari tanpa adegan berlebihan.','Nuansa memilih outfit sebelum bepergian, gerak natural.'],selling:['Hero shot editorial lalu detail, tanpa visual harga atau promo.','Detail visual lembut lalu reveal hero shot.']};
 const order=framePlan.join('\n')+'\nArah kreatif: '+shotStyles[o.concept][o.variant%2];
 const storyboard='Buat satu storyboard 6 panel berurutan untuk video vertikal 9:16 (masing-masing panel 9:16). '+shared+'\n'+order+'\nGambar saja, tanpa judul, teks, angka, watermark, label panel atau logo. Tidak boleh ada wajah terlihat. Sinkron dengan narasi CapCut berikut sebagai konteks kreatif, JANGAN render narasi sebagai teks: \n'+narration;
 const video='Generate video exactly 10 seconds, 9:16 vertical, from the attached original product photos and the six-panel storyboard. '+shared+'\nFollow shots in this exact timeline:\n'+order+'\nPermanent motion-tracked large opaque heart emoji covering EVERY visible face in EVERY frame, including camera movements, new angles and transitions; never expose facial features. Preserve product identity throughout; no body warping, outfit morphing or invented product elements. No text, captions, subtitles, logo, voice-over, speech, music or audio of any kind. Silent video only. Narrative context for editing, NOT spoken or displayed: '+narration;
 const intervals=o.duration===15?'0–4 / 4–10 / 10–15':o.duration===20?'0–5 / 5–14 / 14–20':'0–6 / 6–17 / 17–25';
 const emotionPrompt='Bahasa Indonesia. '+directions[o.emotion]+' Durasi target '+o.duration+' detik; '+wordCount(narration)+' kata. Baca seperti kreator sedang ngobrol dengan satu orang, bukan penyiar katalog. Tekankan hook, beri variasi intonasi pada ide utama, tutup santai. Baca naskah saja, jangan membacakan instruksi ini. Jangan menambah kalimat, nama produk, atau suara efek. Sisakan jeda natural.';
 const editing='CapCut: video Gemini 10 detik → edit '+o.duration+' detik. Perkiraan kecepatan jika diperlambat merata '+(10/o.duration).toFixed(2)+'×; gunakan tahan-frame, potongan detail, zoom halus atau slow motion selektif agar tidak terasa lambat. Bagian pembuka/detail/penutup '+intervals+' detik; sesuaikan pemotongan dengan durasi voice-over aktual. Gunakan musik rendah di bawah narator; tidak perlu teks. Pertahankan emoji hati pada semua frame.';
 return {...o,version:1,productName:ctx.label,storyboard,video,narration,emotionPrompt,editing,provider,segments};
}
