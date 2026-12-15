import {boundedIdentity,cleanCatalogIdentity,supportedCatalogClaims} from './catalog-facts.ts';
import {acceptableContent,repeatedOpening} from './content-quality.ts';
import {respectsFunnel,type ContentPlan} from './content-intelligence.ts';
import {formatThreadsDraft,hasBureaucraticThreadsVoice,type Style} from './threads-strategy.ts';

const editorial={
 conversation:[
  ['Warna andalan','Ada warna yang rasanya selalu aman dipakai, bahkan pas lagi nggak punya ide mau pakai apa.'],
  ['Gaya sendiri','Kadang outfit yang paling sering kita ulang justru yang paling terasa seperti diri sendiri.'],
  ['Isi lemari','Lucu juga, punya banyak baju tapi yang dicari tiap pagi seringnya itu lagi, itu lagi.'],
  ['Pakaian favorit','Outfit favorit nggak harus baru. Kadang cukup ganti cara memakainya biar suasananya beda.'],
  ['Modest sehari hari','Nggak semua hari butuh outfit yang niat banget. Ada hari yang penginnya sederhana saja.'],
  ['Detail outfit','Ada yang lebih suka satu motif kecil daripada motif yang memenuhi seluruh outfit?'],
 ],
 education:[
  ['Motif dan warna','Kalau atasan sudah bermotif ramai, coba bawahan polos dulu. Satu bagian outfit bisa jadi fokus.'],
  ['Lapisan outfit','Kalau mau mencoba outfit berlapis, mulai dari dua warna yang sudah sering dipakai bareng.'],
  ['Proporsi busana','Atasan yang longgar bisa dicoba dengan bawahan berpotongan lurus kalau ingin siluet yang berbeda.'],
  ['Warna netral','Coba ambil satu warna dari motif hijab untuk dipakai di bawahan atau tas.'],
  ['Merawat pakaian','Baju yang jarang dipakai boleh dicek lagi label perawatannya sebelum dicuci bersama koleksi lain.'],
  ['Aksesori sederhana','Kalau bingung mulai dari mana, coba ganti satu aksesori saja dan lihat bedanya di cermin.'],
 ],
 interaction:[
  ['Pilihan warna','Tim warna netral atau tim warna lembut? Mana yang lebih sering keluar dari lemari?'],
  ['Gaya harian','Kalau cuma boleh pilih satu outfit buat akhir pekan, kamu pilih setelan atau dress?'],
  ['Detail favorit','Lebih suka hijab polos atau bermotif kecil kalau pakai atasan yang sederhana?'],
  ['Tas harian','Tas kecil buat barang penting saja atau tas besar buat berjaga-jaga seharian?'],
  ['Pilihan siluet','Ada yang suka atasan longgar dengan bawahan lurus, atau justru sebaliknya?'],
  ['Kebiasaan outfit','Kalau lagi buru-buru, kamu mulai pilih baju dari warna hijab atau dari bawahan?'],
 ],
} as const;
type LocalInput={style:Style;product:unknown;recent:unknown;slot:string;link:string;plan:ContentPlan};
export function threadsLocalFallback(q:LocalInput){
 const commercial=q.style==='direct'||q.style==='soft';
 if(!Number.isFinite(Date.parse(q.slot))||q.plan.stage==='tofu'&&commercial||q.plan.stage==='bofu'&&!commercial)return null;
 const candidates:{topic:string;caption:string}[]=[];
 if(commercial){
  if(!q.product||typeof q.product!=='object')return null;
  const product=q.product as Record<string,unknown>;
  const name=boundedIdentity(cleanCatalogIdentity(typeof product.name==='string'?product.name:''),72);
  if(name.length<3)return null;
  const templates=q.plan.stage==='bofu'?
   [`Lagi melirik ${name}? Ini modelnya buat kamu yang ingin lihat pilihannya lebih dekat.`,`Kalau ${name} masuk daftar incaranmu, lihat model dan pilihan yang tersedia di sini.`,`Simpan dulu ide outfit ini: ${name}. Modelnya bisa kamu lihat di tautan berikut.`,`Penasaran sama ${name}? Lihat pilihan modelnya, siapa tahu cocok dengan gayamu.`]:
   [`Kebayang ${name} dipakai bareng koleksi warna netral yang sudah ada di lemari.`,`Kalau lagi ingin ganti suasana outfit, ${name} bisa jadi salah satu ide untuk dicoba.`,`Gimana kalau mulai dari ${name}, lalu pilih warna pelengkap dari koleksi sendiri?`,`Satu ide outfit hari ini: ${name}. Coba bayangkan dengan warna yang paling sering kamu pakai.`];
  for(const caption of templates)candidates.push({topic:'Inspirasi produk',caption});
 }else{
  if(q.product!=null||q.link!=='')return null;
  const bank=editorial[q.style as keyof typeof editorial];
  if(!bank)return null;
  for(const [topic,caption] of bank)candidates.push({topic,caption});
 }
 const offset=Math.floor(Date.parse(q.slot)/60000)%candidates.length;
 for(let i=0;i<candidates.length;i++){
  const candidate=candidates[(offset+i)%candidates.length];
  try{
   const output=formatThreadsDraft(candidate,q.style,q.link);
   if(hasBureaucraticThreadsVoice(output.caption)||!respectsFunnel(output.caption,q.plan,commercial)||!acceptableContent(output.caption,q.recent)||repeatedOpening(output.caption,q.recent))continue;
   if(commercial&&!supportedCatalogClaims(candidate.caption,JSON.stringify(q.product)))continue;
   return output;
  }catch{/* reject invalid candidate */}
 }
 return null;
}
