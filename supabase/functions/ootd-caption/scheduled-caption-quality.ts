// The same local checks inform the existing editorial pass and gate the final
// scheduled caption. No extra provider requests, no raw caption logging.
import {formatCaption,type Platform} from './format.ts';
import {supportedCatalogClaims} from './catalog-facts.ts';
import {respectsFunnel,type ContentPlan} from './content-intelligence.ts';
import {brandVoiceIssues,containsInstructionLeak,containsUnsupportedPromotion,repeatedContent,repeatedOpening} from './content-quality.ts';
import {selectContextTag} from './ready-captions.ts';

const guidance={
 caption_format_invalid:'Tulis hanya objek JSON valid; caption berisi naskah tanpa URL, harga, hashtag, klaim promo atau kata komersial. Jangan masukkan CTA navigasi kedua.',
 caption_length_invalid:'Gunakan satu atau dua kalimat pendek yang bermakna; jangan menambah filler.',
 caption_unsupported_fact:'Hapus klaim bahan, ukuran, fitur atau negasi yang tidak didukung data. Gunakan nama pendek dan satu observasi gaya sebagai saran, bukan fakta baru.',
 caption_funnel_mismatch:'Ikuti tahap funnel yang diberikan; buang desakan membeli, kelangkaan dan klaim pasti.',
 caption_voice_invalid:'Tulis ulang dengan bahasa percakapan Indonesia, tanpa frasa laporan, slogan generik, atau pengulangan.',
 caption_instruction_leak:'Jangan menyalin instruksi, struktur prompt atau komentar editor ke dalam naskah.',
 caption_promotion_invalid:'Hapus klaim promosi yang tidak terverifikasi.',
 caption_repeated_content:'Ubah ide dan ritme naskah, bukan sekadar sinonim; jangan menyalin riwayat.',
 caption_repeated_opening:'Gunakan enam kata pembuka yang berbeda dari semua contoh riwayat, jangan mulai dengan judul produk yang sama.'
} as const;
export type ScheduledCaptionReason=keyof typeof guidance;
type CaptionContext={platform:Extract<Platform,'facebook'|'instagram'>;product:unknown;plan:ContentPlan;recent:readonly string[];tags:string[];allowedTags:readonly string[];fixedTags:boolean};
const reject=(reason:ScheduledCaptionReason)=>({ok:false as const,reason});
export function validateScheduledCaption(value:unknown,c:CaptionContext){
 let text:string;
 try{
  const selected=value&&typeof value==='object'?(value as Record<string,unknown>).hashtag_candidates:undefined;
  const tags=c.fixedTags?c.tags:selectContextTag(c.tags,c.allowedTags,selected);
  text=formatCaption(c.platform,value,tags).text;
 }catch{return reject('caption_format_invalid');}
 if(text.length<20||text.length>1800)return reject('caption_length_invalid');
 if(!supportedCatalogClaims(text.replace(/#[\p{L}\p{N}_]+/gu,''),JSON.stringify(c.product)??''))return reject('caption_unsupported_fact');
 if(!respectsFunnel(text,c.plan,true))return reject('caption_funnel_mismatch');
 if(brandVoiceIssues(text).length)return reject('caption_voice_invalid');
 if(containsInstructionLeak(text))return reject('caption_instruction_leak');
 if(containsUnsupportedPromotion(text))return reject('caption_promotion_invalid');
 if(repeatedContent(text,c.recent))return reject('caption_repeated_content');
 if(repeatedOpening(text,c.recent))return reject('caption_repeated_opening');
 return {ok:true as const,text};
}
export function captionReviewGuidance(result:ReturnType<typeof validateScheduledCaption>){
 return result.ok?'Validasi lokal naskah awal lulus. Pertahankan bila pemeriksaan editor juga lulus; jangan menambah klaim atau mengulang pembuka.':'Perbaiki temuan validasi lokal sebelum mengembalikan naskah: '+guidance[result.reason];
}
