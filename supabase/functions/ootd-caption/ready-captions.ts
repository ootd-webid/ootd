// Local, deterministic ready-to-copy drafts. Never wait for a provider on open/copy.
import {commercialTag,type Platform} from './format.ts';
import {cleanCatalogIdentity,boundedIdentity} from './catalog-facts.ts';
import {copyFunnelStage} from './content-intelligence.ts';
export type CaptionProduct={id:string;name:string;note?:string;category?:string;slug?:string;status?:string;updated_at?:string;affiliate_url?:string};
export type ReadyCaptions=Record<Platform|'threads',string[]>;
const kinds:[RegExp,string,string,string][]=[
 [/\b(peci|kopiah|songkok)\b/i,'Peci','baju koko polos','BusanaMuslimPria'],
 [/\b(sarung)\b/i,'Sarung','baju koko polos','BusanaMuslimPria'],
 [/\b(gamis|abaya|kaftan|jubah)\b/i,'Gamis','hijab polos dan tas simpel','BusanaMuslim'],
 [/\b(pashmina|pasmina|bergo|khimar|hijab|jilbab|kerudung)\b/i,'Hijab','atasan polos dan warna senada','HijabStyle'],
 [/\b(mukena)\b/i,'Mukena','cek ukuran dan detailnya dulu','PerlengkapanIbadah'],
 [/\b(baju koko|koko|kurta)\b/i,'Baju Koko','celana polos dan sandal simpel','BusanaMuslim'],
 [/\b(blouse|blus|kemeja|tunik|kaos|shirt|atasan|sweater)\b/i,'Atasan','bawahan polos dan tas simpel','PaduPadanAtasan'],
 [/\b(celana|kulot|rok|jeans|skirt|pants)\b/i,'Bawahan','atasan polos dan sepatu simpel','PaduPadanBawahan'],
 [/\b(dress|gaun)\b/i,'Dress','tas kecil dan aksesori simpel','DressStyle'],
 [/\b(outer|cardigan|jaket|blazer|vest)\b/i,'Outer','inner polos dan bawahan senada','PaduPadanOuter'],
 [/\b(sepatu|sneakers|sandal|loafers|heels)\b/i,'Sepatu','outfit dengan warna senada','AlasKaki'],
 [/\b(tas|handbag|tote|sling bag|backpack)\b/i,'Tas','outfit polos atau warna senada','TasFashion'],
 [/\b(jam tangan|jam|watch)\b/i,'Jam Tangan','outfit dengan aksesori minimal','AksesoriFashion'],
 [/\b(setelan|one set|oneset)\b/i,'Setelan','sepatu dan aksesori simpel','SetelanFashion']
];
const clean=(s:string)=>s.normalize('NFKC').replace(/https?:\/\/\S+|www\.\S+|#[\p{L}\p{N}_]+|[<>\u0000-\u001f]/gu,' ').replace(/\s+/g,' ').trim();
const clip=boundedIdentity;
const tag=(s:string)=>'#'+(s.match(/[\p{L}\p{N}]+/gu)??[]).map(x=>x[0].toUpperCase()+x.slice(1).toLowerCase()).join('').slice(0,42);
const uniq=(a:string[])=>[...new Map(a.filter(x=>!commercialTag(x)&&/^#[\p{L}\p{N}_]{2,50}$/u.test(x)).map(x=>[x.toLowerCase(),x])).values()];
const copyContextTags=(type:string)=>[...['Padu Padan','Inspirasi','Ide OOTD','Referensi','Model','Pilihan','Gaya','Koleksi','Rekomendasi','Inspirasi Outfit','Ide Styling','Referensi Outfit','Pilihan Model','Inspirasi Gaya','Ide Padu Padan','Referensi Fashion','Detail','Tips Memilih','Pilihan Outfit'].map(prefix=>tag(prefix+' '+type)),...['Harian','Casual','Fashion','Style','Outfit','Indonesia','Inspiration','Look','Styling','Modest Style','Mix And Match','Fashion Indonesia'].map(suffix=>tag(type+' '+suffix))];
const stop=/^(?:terbaru|kekinian|premium|viral|best|seller|original|mewah|murah|promo|diskon|super|ready|stock|fashion|model|baju|fyp|foryou|trending|hits|terlaris|termurah|recommended|rekomendasi)$/i;
export function productKeywords(p:CaptionProduct){
 const name=clean(p.name).replace(/\b(?:afiliasi|affiliate|komisi|commission)\b/gi,' ').replace(/\b(?:auto checkout|dijamin viral|pasti viral|terlaris|termurah|best seller|100% original|gratis ongkir|stok terbatas|diskon\s*\d+)\b/gi,'').replace(/\s+/g,' ').trim();
 // A title may mention another item as a styling suggestion; prefer the first
 // recognized type in its identity segment, not the order of the type dictionary.
 const identityName=name.split(/\s+(?:untuk|dipadukan dengan|cocok dengan|padu padan dengan)\s+/i)[0];
 const matches=kinds.map(k=>({kind:k,found:identityName.match(k[0])})).filter(x=>x.found!==null).sort((a,b)=>(a.found!.index??0)-(b.found!.index??0));
 const match=matches[0]?.kind;
 const type=matches[0]?.found?.[0]??clean(p.category||'Fashion');
 const display=cleanCatalogIdentity(name.split(/\s+(?:dipadukan dengan|cocok dengan|padu padan dengan|untuk\s+(?=gamis\b|koko\b|hijab\b|rok\b|celana\b|atasan\b|bawahan\b|dress\b|abaya\b))/i)[0]).replace(/\b(?:nyaman|lembut)\b/gi,' ').replace(/\s+/g,' ').trim();
 const compact=/^lorra blouse\b/i.test(display)&&/\bpleated\b/i.test(display)&&/\bknit mix\b/i.test(display)?'Lorra Blouse Pleated Knit Mix'+(/\bsabrina\b/i.test(display)?' Sabrina':''):display;
 const label=clip(compact||type,65);
 const terms=(cleanCatalogIdentity(identityName).match(/[\p{L}\p{N}]+/gu)||[]).filter(x=>!stop.test(x));
 const identity=tag(terms.slice(0,5).join(' '));
 const specific=tag(type);
 // Whole attribute phrases, not arbitrary fragments of the supplier title.
 const context=identityName.toLowerCase();
 const canonicalType=/^(rok|skirt)$/i.test(type)?'Rok':type;
 const phrases:[RegExp,string][]=[[/\b(?:semi[ -]+a[ -]?line)\b/i,'Semi A Line'],[/\b(?:rayon viscose|viscose rayon)\b/i,'Rayon Viscose'],[/\b(?:bengalin|bangalin)\b/i,'Bengalin'],[/\b(?:long skirt|rok panjang)\b/i,'Panjang'],[/\b(?:high[ -]?waist)\b/i,'High Waist'],[/\b(?:lengan panjang)\b/i,'Lengan Panjang'],[/\b(?:katun|cotton)\b/i,'Katun'],[/\b(?:wanita)\b/i,'Wanita'],[/\b(?:pria)\b/i,'Pria']];
 const phraseTags=/\b(?:bukan|tanpa|tidak)\b/i.test(context)?[]:phrases.filter(([pattern])=>pattern.test(context)).map(([,label])=>tag(canonicalType+' '+label));
 const related=uniq([specific,tag(canonicalType),...phraseTags,tag(p.category||type),match?'#'+match[3]:'',identity,'#OutfitOfTheDeen']);
 const tags=uniq([identity,specific,...related]);
 const tip=match?match[2]:'cek detail produk dan sesuaikan dengan kebutuhanmu';
 const detailPatterns:[RegExp,string][]=[[/\bbordir\b/i,'detail bordir'],[/\bpleated\b/i,'detail lipit'],[/\b(?:semi[ -]+a[ -]?line)\b/i,'potongan semi A-line'],[/\bpolka\b/i,'motif polka'],[/\b(?:rayon viscose|viscose rayon)\b/i,'bahan rayon viscose']];
 const note=clean(p.note??'');
 const noteDetailPatterns:[RegExp,string][]=[[/\b(?:detail|aksen) bordir\b/i,'detail bordir'],[/\b(?:potongan|model) semi[ -]+a[ -]?line\b/i,'potongan semi A-line'],[/\bmotif polka\b/i,'motif polka'],[/\b(?:bahan|berbahan) (?:rayon viscose|viscose rayon)\b/i,'bahan rayon viscose']];
 const detail=/\b(?:bukan|tanpa|tidak)\b/i.test(identityName)?undefined:detailPatterns.find(([pattern])=>pattern.test(identityName))?.[1]??(!/\b(?:bukan|tanpa|tidak|padukan|dipadukan|cocok dengan)\b/i.test(note)?noteDetailPatterns.find(([pattern])=>pattern.test(note))?.[1]:undefined);
 return {label,type,identity:tags[0]||'#OutfitOfTheDeen',tags,tip,phraseTags,detail};
}
// Manual Threads videos use local drafts only. Keep the product link separate.
function threadsVideoCaptions(name:string,kind:string,id:string,detail?:string){
 const dilemmas:[RegExp,string][]=[
  [/gamis|abaya|kaftan|dress|gaun|jubah/,'Kalau buat kondangan, kalian bakal pilih hijab senada atau beda warna sekalian?'],
  [/hijab|jilbab|bergo|pashmina|pasmina|khimar|kerudung/,'Kalian biasanya pilih hijab dulu atau baru cari yang cocok setelah bajunya siap?'],
  [/tas|handbag|tote|sling|backpack/,'Tas harus senada sama sepatu nggak sih?'],
  [/sepatu|sneakers|sandal|loafers|heels/,'Kebayang dipakai sama jeans. Kalau kalian bakal paduin sama apa?'],
  [/rok|skirt|kulot|celana|jeans|pants/,'Atasannya enakan dimasukin atau dibiarin keluar aja ya?'],
  [/atasan|blouse|blus|kemeja|tunik|kaos|shirt|sweater/,'Kalau bawahannya cuma boleh pilih satu, rok atau celana?'],
  [/outer|cardigan|jaket|blazer|vest/,'Pakai inner putih atau hitam ya enaknya?'],
  [/koko|kurta|peci|kopiah|songkok/,'Kalau buat Jumatan, kalian tim sarung atau celana?'],
  [/jam|watch/,'Kalau udah pakai jam, masih suka nambah gelang juga nggak?'],
  [/setelan|one set|oneset/,'Kalian tim pakai satu set atau suka tuker pasangannya sama isi lemari?'],
 ];
 const question=dilemmas.find(([pattern])=>pattern.test(kind))?.[1];
 const drafts=[
  name+' nih. '+(question??'Kalau lihat model begini, apa yang pertama kali bikin kalian berhenti scroll?'),
  'Ada yang kalau lihat video begini langsung mikir, “Di rumah udah punya yang mirip belum ya?” 😅\n\nIni '+name+'.',
  detail?'Yang bikin penasaran dari '+name+' ini justru '+detail+'. Kalian juga ngelirik bagian itu nggak?':'Coba lihat '+name+' di video ini. Bagian mana yang paling nyantol di mata kalian?',
  'Pernah nggak sih, niatnya cuma scroll terus malah muter ulang satu video? Kayak video '+name+' ini 😭',
  'Kalau '+name+' masuk wishlist kalian, kira-kira bakal langsung kepakai atau nunggu momen dulu?',
  'Biar nggak lupa namanya, yang di video ini '+name+' ya 🤍',
 ];
 const start=Array.from(id).reduce((sum,ch)=>(sum*31+ch.charCodeAt(0))%drafts.length,0);
 return [...drafts.slice(start),...drafts.slice(0,start)];
}
export function readyCaptions(p:CaptionProduct):ReadyCaptions{
 const {label,type,identity,tags,detail,phraseTags}=productKeywords(p);
 const next=uniq([...tags,...copyContextTags(type)]).filter(t=>t.toLowerCase()!==identity.toLowerCase()&&t.toLowerCase()!=='#afiliasi');
 const brand='#OutfitOfTheDeen';
 // Category-specific editorial angles; do not manufacture first-person experiences.
 const kind=type.toLowerCase(),short=label.replace(/[.!?]+$/,'');
 const detailLine=detail?short+', dengan '+detail+'.':short+'.';
 const angles:[RegExp,string,string,string][]=[
  [/peci|kopiah|songkok/i,'Peci bisa dipadukan dengan koko polos tanpa perlu banyak aksesori.','Warna peci bisa senada dengan baju atau jadi aksen tersendiri.','Kalau sedang mencari peci'],
  [/sarung/i,'Sarung dan koko polos, kombinasi yang nggak perlu banyak tambahan.','Sarung bisa jadi fokus satu outfit.','Buat yang sedang mencari sarung'],
  [/gamis|abaya|kaftan|jubah|dress|gaun/i,'Kalau pakai dress panjang, aksesori nggak harus ikut ramai.','Hijab polos bisa jadi pasangan yang menarik untuk busana bermotif.','Kalau lagi cari satu busana terusan'],
  [/hijab|jilbab|bergo|pashmina|pasmina|khimar|kerudung/i,'Kadang yang mengubah seluruh outfit cuma pilihan hijab.','Paduan hijab dan atasan yang sederhana juga bisa menarik.','Buat yang lagi lihat-lihat model hijab'],
  [/mukena/i,'Model mukena itu soal preferensi; ada yang suka model sederhana, ada yang lebih suka detail.','Bentuk dan detail mukena lebih penting daripada judul panjang di etalase.','Kalau sedang memilih mukena'],
  [/koko|kurta/i,'Koko dan celana polos sudah cukup buat satu kombinasi yang rapi.','Untuk koko bermotif, bawahan polos bisa jadi pasangannya.','Buat yang sedang mencari baju koko'],
  [/rok|skirt|kulot|celana|jeans|pants/i,'Satu bawahan bisa kelihatan berbeda hanya karena ganti atasan.','Kalau ingin siluet yang lebih sederhana, coba atasan polos.','Lagi cari alternatif bawahan'],
  [/atasan|blouse|blus|kemeja|tunik|kaos|shirt|sweater/i,'Atasan yang menarik nggak perlu ditemani banyak aksesori.','Bawahan polos bisa bikin detail atasan lebih kelihatan.','Kalau lagi cari atasan'],
  [/outer|cardigan|jaket|blazer|vest/i,'Outfit yang biasa dipakai bisa berubah dengan satu outer.','Coba lihat outer ini sebagai lapisan untuk inner polos.','Buat yang suka outfit berlapis'],
  [/tas|handbag|tote|sling|backpack/i,'Kadang satu tas cukup untuk mengubah karakter satu outfit.','Tas nggak harus selalu sewarna dengan sepatu.','Kalau lagi mencari tas'],
  [/sepatu|sneakers|sandal|loafers|heels/i,'Ganti alas kaki, suasana outfit pun bisa ikut berubah.','Warna alas kaki bisa disambungkan dengan salah satu warna outfit.','Kalau lagi lihat-lihat alas kaki'],
  [/jam|watch/i,'Aksesori kecil kadang justru jadi bagian yang paling menarik.','Jam tangan bisa jadi satu-satunya aksesori dalam outfit yang simpel.','Buat yang sedang cari jam tangan'],
  [/setelan|one set|oneset/i,'Setelan nggak harus selalu dipakai satu pasang.','Kalau modelnya sesuai, bagian atas dan bawah bisa dicoba dengan isi lemari lain.','Kalau sedang mencari setelan']
 ];
 const chosen=angles.find(([pattern])=>pattern.test(kind));
 const opening=chosen?.[1]??'Model yang simpel pun bisa punya detail menarik.';
 const pairing=chosen?.[2]??'Pilihan model tetap soal selera masing-masing.';
 const decision=chosen?.[3]??'Kalau sedang mencari model seperti ini';
 const mofu=[detailLine,pairing+' '+short+'.',opening+' '+short+'.',detail?short+'. Fokusnya di '+detail+'.':short+'. '+opening,'Tim warna senada atau kontras? '+short+' bisa jadi bahan inspirasi.',short+'. '+pairing+' Simpan dulu kalau sedang cari ide.'];
 const bofu=[short+'. Lihat modelnya di etalase.',decision+'? '+short+'.',detail?detailLine+' Lihat pilihan produknya.':short+'. Cek modelnya.',short+' — kalau model ini yang kamu cari, lihat produknya.',decision+', '+short+' bisa masuk daftar pilihan.',short+'. Lihat detailnya di tautan produk.'];
 const body=(channel:Platform,i:number)=>copyFunnelStage(channel,i)==='bofu'?bofu[i]:mofu[i];
 const suffix=(a:string[])=>'\n\n'+uniq(a).join(' ');
 const shopee=Array.from({length:6},(_,i)=>{
  const selected=uniq([identity,brand]);
  for(const candidate of next.filter(t=>t!==brand)){
   if(selected.length===4)break;
   if(suffix([...selected,candidate]).length+Math.min(label.length+8,52)<=150)selected.push(candidate);
  }
  const s=suffix(selected);const prefix=['','Lihat ','Cek ','Pilihan ','Referensi ','Ide '][i];
  return clip(prefix+label,150-s.length)+s;
 });
 const instagram=Array.from({length:6},(_,i)=>body('instagram',i).replace(/(?: Lihat modelnya di etalase\.| Lihat pilihan produknya\.| Cek modelnya\.| Lihat detailnya di tautan produk\.|, lihat produknya\.)$/,'')+(copyFunnelStage('instagram',i)==='bofu'?' Link produk ada di bio.':'')+suffix([identity,...next.filter(t=>t!==brand).slice(0,1)]));
 const facebook=Array.from({length:6},(_,i)=>body('facebook',i)+suffix([identity,...next.filter(t=>t!==brand).slice(0,3),brand]));
 const tiktok=Array.from({length:6},(_,i)=>body('tiktok',i)+suffix([identity,...next.filter(t=>t!==brand).slice(0,3),brand]));
 // Keep specific tags first; rotate only the remaining relevant tags.
 const typeTag = tag(type);
 const contextTags = copyContextTags(type);
 const generic = new Set(contextTags.map(value => value.toLowerCase()));
 const primary = uniq([identity, typeTag, ...phraseTags, ...next.filter(value => !generic.has(value.toLowerCase()))])
   .filter(value => value.toLowerCase() !== brand.toLowerCase());
 const comment = Array.from({length: 6}, (_, index) => {
   // Keep product facts first when Instagram takes only the first few unused tags.
   const offset = index % Math.max(1, contextTags.length);
   const rotated = [...contextTags.slice(offset), ...contextTags.slice(0, offset)];
   return uniq([...uniq([...primary, ...rotated]).slice(0, 29), brand]).join(' ');
 });
 const threads=threadsVideoCaptions(short||type,kind,p.id,detail);
 return {shopee,comment,threads,tiktok,facebook,instagram};
}
export function instagramComment(bank:string,caption:string){
 const used=new Set((caption.match(/#[\p{L}\p{N}_]+/gu)||[]).map(t=>t.toLowerCase()));
 return uniq(bank.split(/\s+/)).filter(t=>!used.has(t.toLowerCase())).slice(0,Math.min(3,Math.max(0,5-used.size))).join(' ');
}

 // The AI may select one grounded attribute tag, but cannot introduce arbitrary tags.
export function selectContextTag(required:string[],allowed:readonly string[],value:unknown):string[]{
 if(!Array.isArray(value)||required.length!==4)return required;
 const used=new Set(required.map(t=>t.toLowerCase()));
 const eligible=new Map(allowed.filter(t=>!used.has(t.toLowerCase())).map(t=>[t.toLowerCase(),t]));
 for(const candidate of value.slice(0,8)){
  if(typeof candidate!=='string')continue;
  const chosen=eligible.get(candidate.toLowerCase());
  if(chosen)return [required[0],chosen,required[2],required[3]];
 }
 return required;
}
