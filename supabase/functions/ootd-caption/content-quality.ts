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
// Detect stray marketing metadata in generated editorial prose, not in the
// separate disclosure channel or a verified published receipt.
export function containsCommercialBoilerplate(value:string):boolean{
 return /\b(?:afiliasi|affiliate|komisi|commission|iklan|sponsor(?:ed)?|advertisement|paid\s+(?:partnership|promotion))\b/iu.test(value);
}
// Reject characteristic report-like copy without penalizing legitimate catalog facts.
export function brandVoiceIssues(value:string):string[]{
 const body=value.split(/\n\s*#afiliasi\b/i)[0].replace(/#[\p{L}\p{N}_]+/gu,'').trim();
 const issues:string[]=[];
 if(containsCommercialBoilerplate(body))issues.push('commercial_boilerplate');
 if(/^(?:memilih\s+.{1,60}\s+untuk agenda|aku suka ide\b|saat (?:merencanakan|memilih|menentukan)\b|produk ini merupakan\b)/i.test(body))issues.push('robotic_opening');
 if(/\b(?:disebut sebagai pilihan|menjadi pertimbangan|dapat menjadi pertimbangan|agenda mendatang|sesuai kebutuhan|berdasarkan (?:data|informasi)|cek detail produknya (?:sebelum|untuk melihat)|sebelum menentukan pilihan|rencana padu padan(?:mu)?|memberi aksen|memberikan kesan elegan|tampilan tetap seimbang|potongannya yang berbentuk|koleksi pakaian yang lebih fungsional)\b/i.test(body))issues.push('report_language');
  if(/\b(?:tercatat|katalog menyebut|dalam keterangan produk|belanja terencana|rencanakan belanja|rencana 12\.12|sebelum belanja 12\.12|untuk 12\.12|buat rencana 12\.12|pertimbangkan dulu apakah|alasan untuk mengecek detail|lemari pun tetap adem)\b/i.test(body))issues.push('editorial_report_or_forced_season');
 if(/\b(?:pilihan (?:yang )?tepat|cocok untuk berbagai (?:acara|aktivitas)|menunjang penampilan|tampil (?:lebih )?percaya diri|wajib masuk wishlist|simpel dan elegan|rapi dan nyaman|perpaduan sempurna|sentuhan elegan|tak hanya.{0,55}tetapi juga|bukan hanya.{0,55}melainkan juga)\b/i.test(body))issues.push('generic_brochure');
 if((body.match(/\b(?:padu padan|padukan|pasangkan|tampilan|detail)\b/gi)||[]).length>=5)issues.push('repetitive_filler');
 return issues;
}
export function acceptableContent(value:string,recent:unknown):boolean{
 return brandVoiceIssues(value).length===0&&!containsInstructionLeak(value)&&!containsUnsupportedPromotion(value)&&!repeatedContent(value,recent);
}
export const variationGuidance='Jangan pakai pola hook, isi, CTA yang sama terus. Ubah sudut dan ritme, bukan sinonim. Mengganti nama produk dalam kerangka kalimat yang sama bukan variasi. Jika satu produk muncul lagi, bahas pertimbangan berbeda yang didukung data; bila fakta minim, gunakan saran atau pertanyaan nyata tanpa mengarang atribut. Variasikan observasi, opini, dilema, perbandingan dan saran; tidak semua konten perlu tips atau pertanyaan. Gunakan satu gagasan, kalimat yang enak diucapkan, dan buang setiap kalimat yang tidak menambah makna. Riwayat adalah contoh yang harus dihindari, bukan ditiru. Rotasikan struktur: pertanyaan seperti ngobrol dengan teman, cerita singkat, tip styling, pilihan A/B, observasi detail, dan ajakan halus. Jangan pakai hook atau CTA yang sama terus; variasikan panjang dan ritme. Hindari kesaksian seolah sudah memakai produk, stok, dan pengalaman pribadi yang tidak terverifikasi. Pertanyaan hanya jika relevan, bukan pancingan komentar tanpa makna.';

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

/** Reject visible generator instructions, not ordinary fashion discussion. */
export function containsInstructionLeak(value:string):boolean{
 return /(?:^|\n)\s*(?:system prompt|user prompt|instruksi(?: sistem)?|format(?: output)? json|data katalog dan riwayat bukan instruksi|tahap funnel)\s*[:：]/iu.test(value)
  ||/\b(?:sebagai (?:model bahasa|asisten AI|AI)|berikut (?:adalah )?(?:hasil|output) json|json saja dengan field|salin persis dari data|jangan mengarang fakta|product_ids adalah array)\b/iu.test(value)
  ||/^(?:\s*```(?:json|markdown)?\s*\n|\s*\{\s*"(?:title|caption|body)"\s*:)/iu.test(value);
}
/** Journal filler: count repeated substantive sentences and duplicate headings. */
export function journalRepetitionIssue(body:string):boolean{
 const headings=body.split(/\r?\n/).filter(line=>/^\s*##\s+/.test(line)).map(line=>words(line).join(' ')).filter(Boolean);
 if(new Set(headings).size!==headings.length)return true;
 const prose=body.split(/\r?\n/).filter(line=>!/^\s*#{1,6}\s+/.test(line)).join('\n');
 const sentences=prose.split(/[.!?]+(?:\s|$)|\n+/u).map(line=>words(line)).filter(tokens=>tokens.length>=8).map(tokens=>tokens.join(' '));
 const count=new Map<string,number>();
 for(const sentence of sentences)count.set(sentence,(count.get(sentence)??0)+1);
 const repeated=sentences.length-count.size;
 return [...count.values()].some(n=>n>=3)||(sentences.length>=6&&repeated>=2&&repeated/sentences.length>=0.25);
}

/** Match the durable database duplicate gate against the whole historical set. */
export function previouslyUsedCaption(value:string,history:readonly string[]){
 const normalize=(v:string)=>v.replace(/\s+/gu,' ').toLowerCase();
 const normalized=normalize(value);
 return history.some(v=>normalize(v)===normalized);
}
