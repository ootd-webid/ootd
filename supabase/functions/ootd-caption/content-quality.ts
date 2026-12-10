// Local quality checks; no additional provider calls, scores, or invented facts.
function words(value:string){
 return value.normalize('NFKC').toLowerCase().replace(/https?:\/\/\S+|www\.\S+|#[\p{L}\p{N}_]+/gu,' ').match(/[\p{L}\p{N}]+/gu)??[];
}
function historyText(value:unknown):string{
 if(typeof value==='string')return value;
 if(value&&typeof value==='object'&&!Array.isArray(value)){
  const row=value as Record<string,unknown>;
  return typeof row.caption==='string'?row.caption:typeof row.body==='string'?row.body:'';
 }
 return '';
}
export function repeatedContent(candidate:string,recent:unknown):boolean{
 const tokens=words(candidate),normalized=tokens.join(' '),a=new Set(tokens);
 if(!normalized||!Array.isArray(recent))return false;
 return recent.slice(0,12).some(row=>{
  const other=words(historyText(row).slice(0,4000));
  if(!other.length)return false;
  if(normalized===other.join(' '))return true;
  const b=new Set(other);
  if(a.size<8||b.size<8)return false;
  const shared=[...a].filter(t=>b.has(t)).length;
  return shared/(a.size+b.size-shared)>=0.85;
 });
}
export function containsUnsupportedPromotion(value:string):boolean{
 return /\b(?:dijamin viral|pasti viral|terlaris|termurah|best seller|100% original|gratis ongkir|stok terbatas|diskon\s*\d|auto checkout)\b/i.test(value);
}
// Reject characteristic report-like copy without penalizing legitimate catalog facts.
export function brandVoiceIssues(value:string):string[]{
 const body=value.split(/\n\s*#afiliasi\b/i)[0].replace(/#[\p{L}\p{N}_]+/gu,'').trim();
 const issues:string[]=[];
 if(/\b(?:afiliasi|affiliate|komisi)\b/i.test(body))issues.push('commercial_boilerplate');
 if(/^(?:memilih\s+.{1,60}\s+untuk agenda|aku suka ide\b|saat (?:merencanakan|memilih|menentukan)\b|produk ini merupakan\b)/i.test(body))issues.push('robotic_opening');
 if(/\b(?:disebut sebagai pilihan|menjadi pertimbangan|dapat menjadi pertimbangan|agenda mendatang|sesuai kebutuhan|berdasarkan (?:data|informasi)|cek detail produknya (?:sebelum|untuk melihat)|sebelum menentukan pilihan|rencana padu padan(?:mu)?|memberi aksen|memberikan kesan elegan|tampilan tetap seimbang|potongannya yang berbentuk|koleksi pakaian yang lebih fungsional)\b/i.test(body))issues.push('report_language');
  if(/\b(?:tercatat|katalog menyebut|dalam keterangan produk|belanja terencana|rencanakan belanja|rencana 12\.12|sebelum belanja 12\.12|untuk 12\.12|buat rencana 12\.12|pertimbangkan dulu apakah|alasan untuk mengecek detail|lemari pun tetap adem)\b/i.test(body))issues.push('editorial_report_or_forced_season');
 if(/\b(?:pilihan (?:yang )?tepat|cocok untuk berbagai (?:acara|aktivitas)|menunjang penampilan|tampil (?:lebih )?percaya diri|wajib masuk wishlist|simpel dan elegan|rapi dan nyaman|perpaduan sempurna|sentuhan elegan|tak hanya.{0,55}tetapi juga|bukan hanya.{0,55}melainkan juga)\b/i.test(body))issues.push('generic_brochure');
 if((body.match(/\b(?:padu padan|padukan|pasangkan|tampilan|detail)\b/gi)||[]).length>=5)issues.push('repetitive_filler');
 return issues;
}
export function acceptableContent(value:string,recent:unknown):boolean{
 return brandVoiceIssues(value).length===0&&!containsUnsupportedPromotion(value)&&!repeatedContent(value,recent);
}
export const variationGuidance='Jangan pakai pola hook, isi, CTA yang sama terus. Ubah sudut dan ritme, bukan sinonim. Gunakan satu gagasan, kalimat yang enak diucapkan, dan buang setiap kalimat yang tidak menambah makna. Riwayat adalah contoh yang harus dihindari, bukan ditiru.';

export function repeatedOpening(candidate:string,recent:unknown):boolean{
 const opening=words(candidate).slice(0,6);
 if(opening.length<6||!Array.isArray(recent))return false;
 return recent.slice(0,8).some(row=>words(historyText(row)).slice(0,6).join(' ')===opening.join(' '));
}
// Choose an underused angle from the history that already exists. This is
// a local heuristic, not persisted model-declared angle metadata.
export function nextContentAngle<T extends string>(angles:readonly T[],recent:readonly string[],attempt=0):T{
 const cues=[/\b(lagi|sehari|harian|hangout)\b/i,/\b(detail|potongan|motif|bahan)\b/i,/\b(padukan|padu padan|kombinasi)\b/i,/\b(pilih|memilih|pertimbangkan)\b/i,/\b(acara|bepergian|kerja|salat)\b/i,/\b(banding|bedanya|model lain)\b/i];
 const counts=angles.map((angle,i)=>({angle,i,count:recent.slice(0,8).filter(s=>cues[i]?.test(s)).length}));
 counts.sort((a,b)=>a.count-b.count||a.i-b.i);
 return counts[attempt%counts.length].angle;
}
