// Shared strategy layer. Plans are controlled by the scheduler, never by model output.
export type FunnelStage='tofu'|'mofu'|'bofu';
export type ContentPlan={stage:FunnelStage;angle:string;topic:string;contextCategory?:string};

const categoryTopics:Record<string,string>={
 'busana-muslim':'padu padan busana muslim untuk kegiatan harian tanpa menghakimi pilihan orang lain',
 dress:'proporsi dress dengan lapisan atau aksesori yang sesuai',
 hijab:'pilihan warna dan bentuk hijab untuk melengkapi outfit',
 atasan:'hubungan potongan atasan dengan bawahan yang sudah dimiliki',
 bawahan:'proporsi bawahan dan atasan dalam satu outfit',
 outer:'lapisan luar dan keseimbangan warna outfit',
 setelan:'cara memakai bagian setelan bersama koleksi lain',
 tas:'pertimbangan bentuk tas dan kebutuhan kegiatan',
 sepatu:'padu padan alas kaki berdasarkan kegiatan',
 aksesoris:'aksen aksesori tanpa membuat outfit terlalu ramai'
};
export function copyFunnelStage(platform:string,variant=0):FunnelStage{
 if(platform==='shopee'||platform==='tiktok')return 'bofu';
 return Math.abs(Math.trunc(variant))%3===1?'bofu':'mofu';
}
export function categoryTopic(category:unknown):string{
 return typeof category==='string'&&Object.hasOwn(categoryTopics,category)?categoryTopics[category]:'';
}

const topics:Record<string,{stage:FunnelStage;topic:string}>={
 warna_senada:{stage:'tofu',topic:'Padu padan warna dan aksen'},
 lemari_harian:{stage:'tofu',topic:'Ide dari pakaian yang sudah ada'},
 situasi_harian:{stage:'tofu',topic:'Outfit untuk kegiatan sehari-hari'},
 wear_your_values:{stage:'tofu',topic:'Gaya modest yang personal'},
 siluet:{stage:'tofu',topic:'Proporsi dan siluet busana'},
 perawatan:{stage:'tofu',topic:'Merawat pakaian yang sudah dimiliki'},
 detail_nyata:{stage:'mofu',topic:'Detail model yang patut diperhatikan'},
 padu_padan:{stage:'mofu',topic:'Cara memadukan dengan koleksi sendiri'},
 pertimbangan:{stage:'mofu',topic:'Pertimbangan memilih potongan'},
 kebutuhan:{stage:'mofu',topic:'Kebutuhan outfit untuk satu kegiatan'},
 perbandingan:{stage:'mofu',topic:'Perbandingan hanya dari fakta atau prinsip styling'},
 tekstur:{stage:'mofu',topic:'Warna dan tekstur sebagai pertimbangan'},
 pembeda:{stage:'bofu',topic:'Satu pembeda produk yang diketahui'},
 konteks_pakai:{stage:'bofu',topic:'Satu penggunaan yang benar-benar tercatat'},
 pilihan_model:{stage:'bofu',topic:'Pilihan model dan detail yang tercatat'},
 cek_detail:{stage:'bofu',topic:'Satu alasan relevan untuk mengecek detail'}
};
export function readContentPlan(value:unknown,commercial:boolean,fallback:FunnelStage):ContentPlan{
 const raw=value&&typeof value==='object'?value as Record<string,unknown>:{};
 if(typeof raw.angle==='string'&&Object.hasOwn(topics,raw.angle)){
  const expected=topics[raw.angle];
  if(raw.stage===expected.stage&&raw.topic===expected.topic&&(commercial?expected.stage!=='tofu':expected.stage!=='bofu'))return {stage:expected.stage,angle:raw.angle,topic:expected.topic,...(!commercial&&categoryTopic(raw.context_category)?{contextCategory:String(raw.context_category)}:{})};
 }
 const stage=commercial?(fallback==='bofu'?'bofu':'mofu'):(fallback==='mofu'?'mofu':'tofu');
 const angle=stage==='bofu'?'pembeda':stage==='mofu'?'pertimbangan':'situasi_harian';
 return {stage,angle,topic:topics[angle].topic};
}
export function funnelPrompt(plan:ContentPlan,commercial:boolean,category?:unknown){
 const goal=plan.stage==='tofu'
  ?'TOFU: bikin orang merasa relate, tersenyum, penasaran atau punya sudut pandang baru. Pilih dilema sehari-hari, opini, humor ringan, kebiasaan, preferensi, perawatan, atau pengamatan; jangan selalu soal kombinasi warna. Tidak wajib memberi tips. Tanpa jualan, produk, tautan atau CTA pembelian.'
  :plan.stage==='mofu'
  ?'MOFU: bantu orang membayangkan pilihan yang cocok lewat satu contoh nyata, perbandingan atau detail. Jangan berubah jadi iklan atau nasihat. Untuk konten produk, biarkan manfaat nyata terlihat; CTA tidak wajib.'
  :'BOFU: bantu orang yang sudah tertarik mengambil keputusan. Sebut pembeda model yang nyata dan satu CTA bila dibutuhkan; tidak wajib hook atau pertanyaan. Jika pembaca sudah tertarik, buat keputusan lebih mudah, bukan sekadar menyuruh membeli. Contoh ritme: Rok semi A-line untuk yang suka siluet melebar tanpa banyak detail. Lihat modelnya. Jangan mengarang fakta atau menyalin contoh. Bukan ceramah styling atau nasihat merencanakan belanja. Tanpa diskon, kelangkaan, atau klaim palsu.';
 return '\nTAHAP FUNNEL: '+goal+' Sudut: '+plan.topic+'. '+(categoryTopic(category??plan.contextCategory)?'Konteks: '+categoryTopic(category??plan.contextCategory)+'. ':'')+' Tahap ini mengalahkan gaya slot jika bertentangan. Jangan memaksakan topik yang tidak didukung; tetap pada satu ide. '+(commercial?'Tautan dan status komersial ditangani di luar naskah; jangan tulis URL, hashtag, afiliasi, affiliate, atau komisi. ':'Tanpa tautan, promosi atau CTA pembelian.')+' Jangan menyebut tahap funnel dalam tulisan.';
}
export function respectsFunnel(text:string,plan:ContentPlan,commercial:boolean){
 // Validate the model's body, not a subsequently attached affiliate URL.
 const body=(commercial&&plan.stage!=='tofu'?text.split(/\n\s*#afiliasi\b/i)[0]:text).trim();
 if(!body||/\b(?:stok terbatas|buruan checkout|wajib punya|dijamin viral|pasti nyaman|beli sekarang juga)\b/i.test(body))return false;
 if(!commercial||plan.stage==='tofu'){
  if(/https?:\/\/|www\.|#afiliasi|\b(?:cek link|klik link|link di bio|checkout|beli sekarang|pesan sekarang|keranjang kuning|dapatkan sekarang|cek produknya)\b/i.test(body))return false;
 }
 if(plan.stage==='mofu'&&/\b(?:langsung beli|langsung checkout|buruan beli|jangan sampai kehabisan)\b/i.test(body))return false;
 return true;
}
