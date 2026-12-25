// Stable per publication: retries and Studio previews use the same comment.
const banks=[
 {match:/\b(gamis|abaya|dress|kaftan|jubah)\b/i,items:['Tim warna netral atau warna yang lebih berani?','Kalau buat acara keluarga, kamu pilih gaya simpel atau lebih formal?','Model seperti ini paling suka kamu padukan dengan hijab warna apa?']},
 {match:/\b(hijab|pashmina|khimar|jilbab|kerudung|bergo)\b/i,items:['Kamu tim hijab polos atau bermotif?','Warna hijab apa yang paling sering kamu pakai?','Lebih suka styling hijab simpel atau sedikit berlayer?']},
 {match:/\b(mukena|peci|sarung|koko|ibadah|salat)\b/i,items:['Kalau memilih perlengkapan ibadah, detail apa yang paling kamu perhatikan?','Kamu lebih suka model polos atau bermotif?','Pilihan seperti ini cocok dengan seleramu nggak?']},
 {match:/\b(tas|sepatu|sandal|jam|aksesori)\b/i,items:['Kalau soal aksesori, kamu tim warna senada atau kontras?','Kamu biasanya memilih model simpel atau yang jadi statement?','Detail mana yang pertama kali menarik perhatianmu?']},
 {match:/\b(celana|rok|blouse|atasan|kemeja|tunik|outer|outfit)\b/i,items:['Kamu akan memadukan outfit ini dengan warna apa?','Tim gaya monokrom atau mix warna?','Kalau dipakai sehari-hari, kamu pilih styling yang mana?']}
];
const historicalGeneral=['Kalau menurut kamu, detail apa yang paling menarik?','Simpan dulu kalau butuh ide untuk referensi berikutnya.','Kamu lebih suka gaya simpel atau dengan sedikit aksen?','Ada rekomendasi padu padan lain? Cerita di sini, ya.','Kalau kamu, akan pilih gaya seperti apa?','Pernah bingung memilih model yang cocok dengan gaya sendiri?'];
const historicalProduct=['Kalau penasaran sama detail produknya, cek link di bio, ya.','Simpan dulu, siapa tahu nanti butuh referensi model ini.'];
const general=['Detail mana yang paling menarik perhatianmu?','Kalau punya pilihan lain, kamu akan padukan dengan apa?','Lebih suka gaya simpel atau dengan sedikit aksen?','Apa yang biasanya kamu pertimbangkan sebelum memilih outfit?','Kalau kamu, akan pilih gaya seperti apa?','Pernah bingung memilih model yang cocok dengan gaya sendiri?','Untuk kegiatan apa kamu akan pakai gaya seperti ini?','Menurutmu, warna apa yang paling mudah dipadukan?'];
const product=['Kalau melihat model seperti ini, apa yang ingin kamu tahu lebih dulu?','Detail atau warna, mana yang lebih menentukan pilihanmu?'];
const normalize=(s:string)=>s.trim().replace(/\s+/g,' ').toLowerCase();
export function instagramEngagementComment(caption:string,seed:string='',editorial=false){
 const body=caption.replace(/#[\p{L}\p{N}_]+/gu,' ');
 const topics=banks.find(x=>x.match.test(body))?.items??[];
 const all=[...topics,...general,...(editorial?[]:product)];
 let h=0;for(const c of (seed||body))h=(Math.imul(h,31)+c.charCodeAt(0))>>>0;
 return all[h%all.length];
}
export function isInstagramEngagementComment(value:string){
 return [...banks.flatMap(x=>x.items),...general,...product,...historicalGeneral,...historicalProduct,'Cek link di bio.'].some(x=>normalize(x)===normalize(value));
}
