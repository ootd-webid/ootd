// These are suggestions, not product attributes. A category is inferred only
// from the name, and every candidate still passes the existing content gates.
import type {CategorySlug} from './categories.ts';
import type {FunnelStage} from './content-intelligence.ts';
type Template={topic:string;body:string};
type Bank={mofu:readonly Template[];bofu:readonly Template[]};
const t=(topic:string,body:string):Template=>({topic,body});
const generic:Bank={
 mofu:[
  t('Koleksi sendiri','Kebayang {name} dipakai bareng koleksi warna netral yang sudah ada di lemari.'),
  t('Gaya harian','Kalau lagi ingin ganti suasana outfit, {name} bisa jadi salah satu ide untuk dicoba.'),
  t('Warna pelengkap','Gimana kalau mulai dari {name}, lalu pilih warna pelengkap dari koleksi sendiri?'),
  t('Ide outfit','Satu ide outfit hari ini: {name}. Coba bayangkan dengan warna yang paling sering kamu pakai.'),
 ],
 bofu:[
  t('Pilihan model','Lagi melirik {name}? Lihat modelnya lebih dekat dan cocokkan dengan gaya yang kamu suka.'),
  t('Model incaran','Kalau {name} masuk daftar incaranmu, lihat model dan pilihan yang tersedia di sini.'),
  t('Referensi outfit','Simpan dulu ide outfit ini: {name}. Modelnya bisa kamu lihat di tautan berikut.'),
  t('Lihat model','Penasaran sama {name}? Lihat pilihan modelnya, siapa tahu cocok dengan gayamu.'),
 ],
};
const specific:Partial<Record<CategorySlug,Bank>>={
 tas:{
  mofu:[
   t('Isi tas harian','Barang bawaan cuma sedikit atau banyak? Bayangkan {name} bareng barang yang biasa kamu bawa.'),
   t('Tas dan outfit','Outfit polos bisa terasa beda dengan ganti tas saja. Salah satu referensinya: {name}.'),
   t('Pilihan tas','Kalau biasa berangkat dengan satu tas andalan, gimana kalau sesekali coba gaya {name}?'),
  ],
  bofu:[
   t('Model tas','Lagi cari tas? Lihat bentuk dan ukuran {name}, lalu cocokkan dengan barang bawaanmu.'),
   t('Detail tas','Kalau {name} menarik perhatianmu, lihat bagian tali dan bukaan tasnya biar gampang dibandingkan dengan tas lain.'),
   t('Referensi tas','Buat yang lagi membandingkan model tas, {name} bisa dilihat lebih dekat lewat tautan ini.'),
  ],
 },
 hijab:{
  mofu:[
   t('Hijab dan motif','Atasan bermotif atau polos, rasanya bisa beda tergantung hijabnya. {name} bisa jadi referensi.'),
   t('Gaya hijab','Satu ide buat hijab hari ini: {name} dengan atasan yang sudah sering kamu pakai.'),
  ],
  bofu:[
   t('Bentuk hijab','Lagi mencari bentuk hijab yang pas dengan gaya sendiri? Lihat model {name} lebih dekat.'),
   t('Referensi hijab','Kalau {name} menarik perhatianmu, cek bentuk dan pilihan warna yang tersedia.'),
  ],
 },
 atasan:{
  mofu:[
   t('Atasan dan bawahan','Rok atau celana favorit yang itu lagi bisa terasa beda kalau ganti atasan. Coba bayangkan {name}.'),
   t('Proporsi atasan','Kebayang {name} dengan bawahan polos, lalu lihat proporsinya tanpa banyak tambahan aksesori.'),
  ],
  bofu:[
   t('Model atasan','Lagi cari atasan buat dipakai bareng bawahan favorit? Lihat potongan {name} lebih dekat.'),
   t('Detail atasan','Kalau tertarik dengan {name}, lihat potongan dan ukuran yang tersedia, bukan cuma fotonya.'),
  ],
 },
 bawahan:{
  mofu:[
   t('Proporsi bawahan','Atasan sederhana bisa jadi pasangan yang menarik buat {name}. Coba bayangkan siluetnya di cermin.'),
   t('Pilihan bawahan','Kalau sering pakai atasan yang sama, coba bayangkan kombinasinya dengan {name}.'),
  ],
  bofu:[
   t('Potongan bawahan','Lagi membandingkan model bawahan? Lihat potongan {name} dan pilihan ukurannya.'),
   t('Referensi bawahan','Kalau {name} cocok dengan bayangan outfitmu, lihat modelnya lebih dekat di sini.'),
  ],
 },
 'busana-muslim':{
  mofu:[
   t('Gaya busana muslim','Baju muslim yang sudah jadi andalan bisa dipadukan dengan aksesori berbeda. {name} bisa jadi referensi.'),
   t('Outfit keluarga','Bayangkan {name} untuk gaya acara keluarga, dengan aksesori yang sudah ada di rumah.'),
  ],
  bofu:[
   t('Model busana muslim','Kalau sedang mencari busana muslim, lihat potongan {name} dan ukuran yang tersedia.'),
   t('Pilihan busana','Lihat model {name} lebih dekat kalau kamu lagi mencari inspirasi busana muslim.'),
  ],
 },
 dress:{
  mofu:[
   t('Dress dan aksesori','Satu dress dengan pilihan aksesori yang berbeda bisa memberi suasana baru. {name} jadi salah satu referensinya.'),
   t('Proporsi dress','Kebayang {name} dengan tas favorit tanpa perlu banyak tambahan aksesori.'),
  ],
  bofu:[
   t('Model dress','Lagi membandingkan dress? Lihat potongan {name} dan cek pilihan ukuran yang tersedia.'),
   t('Referensi dress','Kalau suka model dress ini, {name} bisa dilihat lebih dekat lewat tautan berikut.'),
  ],
 },
 outer:{
  mofu:[
   t('Outfit berlapis','Coba bayangkan {name} dipakai sebagai lapisan di atas outfit yang biasanya kamu pakai.'),
   t('Gaya outer','Baju polos yang sering dipakai bisa punya kombinasi baru dengan outer. Referensinya {name}.'),
  ],
  bofu:[
   t('Model outer','Lagi cari outer untuk koleksi sendiri? Lihat potongan {name} lebih dekat.'),
   t('Detail outer','Kalau {name} masuk incaran, cek model dan ukuran sebelum memutuskan.'),
  ],
 },
 setelan:{
  mofu:[
   t('Gaya setelan','Setelan nggak harus selalu dipakai dengan cara yang sama. {name} bisa jadi inspirasi kombinasi baru.'),
   t('Referensi setelan','Kebayang {name} dengan aksesori yang biasa kamu pakai, tanpa perlu menambah banyak barang.'),
  ],
  bofu:[
   t('Model setelan','Lagi membandingkan setelan? Lihat model {name} dan cek isi paket yang ditawarkan.'),
   t('Pilihan setelan','Kalau tertarik dengan {name}, lihat detail model dan pilihan ukurannya.'),
  ],
 },
 sepatu:{
  mofu:[
   t('Alas kaki dan outfit','Kadang ganti alas kaki saja sudah bikin outfit terasa beda. Salah satu referensinya {name}.'),
   t('Pilihan alas kaki','Bayangkan {name} dipadukan dengan celana atau rok yang paling sering kamu pakai.'),
  ],
  bofu:[
   t('Model alas kaki','Lagi cari alas kaki? Lihat bentuk {name} dan cek panduan ukuran yang tersedia.'),
   t('Referensi alas kaki','Kalau model {name} menarik perhatianmu, lihat lebih dekat lalu cocokkan dengan ukuran kakimu.'),
  ],
 },
 aksesoris:{
  mofu:[
   t('Aksesori outfit','Satu aksesori bisa cukup untuk mengubah suasana outfit polos. Coba bayangkan {name}.'),
   t('Gaya aksesori','Kalau suka outfit sederhana, {name} bisa jadi satu ide tambahan tanpa banyak lapisan.'),
  ],
  bofu:[
   t('Detail aksesori','Lagi cari satu detail pelengkap outfit? Lihat model {name} lebih dekat.'),
   t('Pilihan aksesori','Kalau {name} menarik perhatianmu, cek bentuk dan ukuran yang ditawarkan.'),
  ],
 },
};
function historyBody(value:unknown){
 const body=typeof value==='string'?value:value&&typeof value==='object'&&typeof (value as {caption?:unknown}).caption==='string'?(value as {caption:string}).caption:'';
 return body.split(/\n\s*#afiliasi\b/i)[0].trim().toLowerCase().replace(/\s+/g,' ');
}
function frameCount(template:Template,recent:unknown){
 if(!Array.isArray(recent))return 0;
 const [head,tail]=template.body.toLowerCase().split('{name}');
 return recent.slice(0,12).filter(item=>{const body=historyBody(item);return body.startsWith(head)&&body.endsWith(tail)&&body.length>head.length+tail.length;}).length;
}
// Hash the actual slot and planned angle rather than minute modulo bank size.
// Common 08:00/10:00/13:30 slots otherwise repeatedly select the same frames.
export function editorialOffset(seed:string,length:number){
 let hash=2166136261;
 for(let i=0;i<seed.length;i++)hash=Math.imul(hash^seed.charCodeAt(i),16777619);
 return (hash>>>0)%length;
}
export function commercialLocalCandidates(category:CategorySlug,stage:FunnelStage,name:string,seed:string,recent:unknown){
 if(stage==='tofu')return [];
 const pool=[...(specific[category]?.[stage]??[]),...generic[stage]];
 const offset=editorialOffset(seed,pool.length);
 return pool.map((_,i)=>pool[(i+offset)%pool.length])
  .map((template,i)=>({template,i,count:frameCount(template,recent),specific:specific[category]?.[stage].includes(template)}))
  .sort((a,b)=>a.count-b.count||Number(Boolean(b.specific))-Number(Boolean(a.specific))||a.i-b.i)
  .map(({template})=>({topic:template.topic,caption:template.body.replace('{name}',()=>name)}));
}
