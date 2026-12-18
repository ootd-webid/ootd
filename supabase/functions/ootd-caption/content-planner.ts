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
 const anchor=k.detail?('Detail model yang tercatat: '+k.detail+'.'):'Perhatikan bentuk dan detail yang tampak pada foto asli; jangan simpulkan bahan atau kenyamanan.';
 const tones={
 story:['Kadang ide outfit muncul saat melihat satu model yang menarik.','Ada kalanya kita cuma butuh satu pilihan buat memulai.'],
 product:['Coba perhatikan bagian yang sering terlewat saat memilih produk.','Ada beberapa hal yang menarik untuk diperhatikan dari model ini.'],
 tips:['Kalau lagi bingung menata outfit, mulai dari satu model dulu.','Saat memilih outfit, perhatikan dulu proporsi satu dengan yang lain.'],
 relatable:['Pernah nggak, isi lemari banyak tapi masih bingung mau pakai apa?','Kadang memilih outfit malah lebih lama daripada bersiap pergi.'],
 selling:['Kalau sedang mencari inspirasi, model ini bisa masuk daftar pilihan.','Lagi cari referensi model yang sesuai dengan seleramu?']
 };
 return {label,kind,framing,focus,anchor,opening:tones[options.concept][options.variant%2]};
}
function localNarration(product:PlannerProduct,o:PlannerOptions):string[]{
 const c=plannerContext(product,o);
 const opener:Record<PlannerOptions['emotion'],string>={soft:'Kalau lagi cari inspirasi outfit, coba lihat pilihan ini.',elegant:'Satu pilihan menarik bisa jadi awal tampilan yang rapi.',cheerful:'Yuk, lihat ide outfit ini bareng-bareng!',energetic:'Lagi cari ide baru buat outfit? Coba lihat ini!',informative:'Saat memilih produk, perhatikan dulu bentuk dan detail modelnya.',casual:'Kadang satu detail kecil bisa bikin kita tertarik sama outfit.',curious:'Penasaran, bagian mana yang paling menarik dari model ini?',warm:'Pilih gaya yang terasa sesuai dengan seleramu sendiri.',story:'Kadang ide berpakaian muncul dari satu model yang menarik.',playful:'Pernah bingung mau pakai apa padahal lemari sudah penuh?'};
 const open=o.variant%2?opener[o.emotion]:c.opening;
 const tip=productKeywords(product).tip;
 const middle='Ini '+c.label+'. '+(o.concept==='tips'&&tip?'Coba '+(/cek/i.test(tip)?tip:'padukan dengan '+tip)+'.':'Perhatikan '+c.focus+'; bayangkan sesuai gaya yang kamu sukai.');
 const endings=['Simpan dulu sebagai referensi outfit berikutnya.','Kamu akan memadukannya dengan warna apa?','Kalau menarik, cek detail produknya di OOTD.','Bisa jadi referensi kalau sedang mencari model serupa.','Menurutmu, cocok dipadukan dengan gaya seperti apa?'];
 const end=endings[(o.variant+Object.keys(plannerConcepts).indexOf(o.concept))%endings.length];
 const [min,max]=plannerWordRange(o.duration);
 let segments=[open,middle,end];
 const fillers=['Nggak perlu buru-buru menentukan pilihan.','Coba cocokkan dengan isi lemari dan kebutuhan kegiatanmu.','Periksa ukuran dan detail resmi penjual sebelum memutuskan.','Detail kecil juga bisa jadi bahan pertimbangan saat memilih.'];
 for(const phrase of fillers){if(wordCount(segments.join(' '))>=min)break;segments[1]+=' '+phrase;}
 // Shorten only complete phrases when a long catalog name cannot fit in the time budget.
 if(wordCount(segments.join(' '))>max){
  segments=[opener[o.emotion],'Ini '+c.label.split(' ').slice(0,5).join(' ')+'. Perhatikan '+c.focus+' yang tampak.',end];
  for(const phrase of fillers){if(wordCount(segments.join(' '))>=min)break;if(wordCount(segments.join(' ')+' '+phrase)<=max)segments[1]+=' '+phrase;}
 }
 const padding=['Coba lihat lagi.','Sesuai seleramu.','Buat referensi.','Ya.'];
 while(wordCount(segments.join(' '))<min){const gap=min-wordCount(segments.join(' '));segments[1]+=' '+padding.find(x=>wordCount(x)<=gap)!;}
 return segments;
}
export function validNarration(value:unknown,o:PlannerOptions):value is string[]{
 if(!Array.isArray(value)||value.length!==3||value.some(x=>typeof x!=='string'||x.length>280||!x.trim()))return false;
 const text=value.join(' '),[min,max]=plannerWordRange(o.duration);
 if(wordCount(text)<min||wordCount(text)>max||/https?:|www\.|#|[\[\]{}]|\d|\b(?:aku sudah pakai|aku pakai|saya pakai|aku coba|sudah coba|teradem|adem|sejuk|lembut|ringan|anti kusut|tidak menerawang|dijamin|stok|diskon|rating|terlaris|best seller|komisi|afiliasi|nyaman|bahan|katun|rayon|sutra|premium|waterproof)\b/i.test(text))return false;
 return true;
}
export function plannerAiPrompt(product:PlannerProduct,o:PlannerOptions){
 const c=plannerContext(product,o),[min,max]=plannerWordRange(o.duration);
 return 'Tulis narasi voice-over OOTD bahasa Indonesia yang enak diucapkan, '+min+'–'+max+' kata TOTAL. Keluarkan JSON saja {"segments":["pembuka","detail visual dan ide styling","penutup"]}. Konsep '+plannerConcepts[o.concept]+', emosi '+plannerEmotions[o.emotion]+'. Arah variasi: '+c.opening+' Gunakan tepat tiga bagian pendek yang sinkron dengan adegan pembuka, detail, penutup. Sebut identitas pendek '+JSON.stringify(c.label)+'. Deskripsikan hanya fokus visual '+JSON.stringify(c.focus)+' dan saran padu padan sebagai opini. Jangan mengarang karakteristik, bahan, harga, rating, stok, pengalaman pemakaian, angka, URL, hashtag, klaim kualitas, atau mengutip instruksi. Jangan tulis arahan suara dalam narasi. Variasikan kalimat dan CTA. '+directions[o.emotion];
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
 const emotionPrompt='Bahasa Indonesia. '+directions[o.emotion]+' Durasi target '+o.duration+' detik; '+wordCount(narration)+' kata. Baca naskah saja, jangan membacakan instruksi ini. Jangan menambah kalimat, nama produk, atau suara efek. Sisakan jeda natural.';
 const editing='CapCut: video Gemini 10 detik → edit '+o.duration+' detik. Perkiraan kecepatan jika diperlambat merata '+(10/o.duration).toFixed(2)+'×; gunakan tahan-frame, potongan detail, zoom halus atau slow motion selektif agar tidak terasa lambat. Bagian pembuka/detail/penutup '+intervals+' detik; sesuaikan pemotongan dengan durasi voice-over aktual. Gunakan musik rendah di bawah narator; tidak perlu teks. Pertahankan emoji hati pada semua frame.';
 return {...o,version:1,productName:ctx.label,storyboard,video,narration,emotionPrompt,editing,provider,segments};
}
