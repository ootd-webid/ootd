// Local, deterministic ready-to-copy drafts. Never wait for a provider on open/copy.
import type {Platform} from './format.ts';
export type CaptionProduct={id:string;name:string;note?:string;category?:string;slug?:string;status?:string;updated_at?:string;affiliate_url?:string};
export type ReadyCaptions=Record<Platform,string[]>;
const kinds:[RegExp,string,string,string][]=[
 [/\b(sarung)\b/i,'Sarung','baju koko polos','BusanaMuslimPria'],
 [/\b(gamis|abaya|kaftan|jubah)\b/i,'Gamis','hijab polos dan tas simpel','BusanaMuslim'],
 [/\b(pashmina|bergo|khimar|hijab|jilbab|kerudung)\b/i,'Hijab','atasan polos dan warna senada','HijabStyle'],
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
const clip=(s:string,n:number)=>s.length<=n?s:s.slice(0,n).replace(/\s+\S*$/,'').trim()||s.slice(0,n);
const tag=(s:string)=>'#'+(s.match(/[\p{L}\p{N}]+/gu)??[]).map(x=>x[0].toUpperCase()+x.slice(1).toLowerCase()).join('').slice(0,42);
const uniq=(a:string[])=>[...new Map(a.filter(x=>/^#[\p{L}\p{N}_]{2,50}$/u.test(x)).map(x=>[x.toLowerCase(),x])).values()];
const stop=/^(?:terbaru|kekinian|premium|viral|best|seller|original|mewah|murah|promo|diskon|super|ready|stock|fashion|model|baju|fyp|foryou|trending|hits|terlaris|termurah|recommended|rekomendasi)$/i;
export function productKeywords(p:CaptionProduct){
 const name=clean(p.name).replace(/\b(?:auto checkout|dijamin viral|pasti viral|terlaris|termurah|best seller|100% original|gratis ongkir|stok terbatas|diskon\s*\d+)\b/gi,'').replace(/\s+/g,' ').trim();
 // A title may mention another item as a styling suggestion; prefer the first
 // recognized type in its identity segment, not the order of the type dictionary.
 const identityName=name.split(/\s+(?:untuk|dipadukan dengan|cocok dengan|padu padan dengan)\s+/i)[0];
 const matches=kinds.map(k=>({kind:k,found:identityName.match(k[0])})).filter(x=>x.found!==null).sort((a,b)=>(a.found!.index??0)-(b.found!.index??0));
 const match=matches[0]?.kind;
 const type=matches[0]?.found?.[0]??clean(p.category||'Fashion');
 const display=name.replace(/\b(?:terbaru|kekinian|mewah|elegant|premium|nyaman|lembut|genz|gen alpha|gen millenium|gen x)\b/gi,' ').replace(/\s+/g,' ').trim();
 const compact=/^lorra blouse\b/i.test(display)&&/\bpleated\b/i.test(display)&&/\bknit mix\b/i.test(display)?'Lorra Blouse Pleated Knit Mix'+(/\bsabrina\b/i.test(display)?' Sabrina':''):display;
 const label=clip(compact||type,65);
 const terms=(identityName.match(/[\p{L}\p{N}]+/gu)||[]).filter(x=>!stop.test(x));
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
 const detail=/\b(?:bukan|tanpa|tidak)\b/i.test(identityName)?undefined:detailPatterns.find(([pattern])=>pattern.test(identityName))?.[1];
 return {label,type,identity:tags[0]||'#OutfitOfTheDeen',tags,tip,phraseTags,detail};
}
export function readyCaptions(p:CaptionProduct):ReadyCaptions{
 const {label,type,identity,tags,tip,detail}=productKeywords(p);
 const next=tags.filter(t=>t.toLowerCase()!==identity.toLowerCase());
 const brand='#OutfitOfTheDeen';
 const intro=[detail?('Yang menarik dari '+label+' ada di '+detail+'.'):label+'.','Aku kepikiran padu padan ini buat '+label+'.','Ide buat lemari: '+label+'.','Kalau lagi cari '+type.toLowerCase()+', ini yang bikin aku melirik: '+label+'.','Aku simpan '+label+' buat referensi padu padan.','Satu ide outfit buat nanti: '+label+'.'];
 const suggestion=tip.startsWith('cek ')?'':('Coba padukan dengan '+tip+'.');
 const endings=['Cek detailnya dulu, ya.','Lihat modelnya dulu, siapa tahu cocok.','Simpan buat referensi outfit nanti.','Boleh cek dulu sebelum pilih.','Kalau suka modelnya, lihat detail produknya.','Pilih yang paling pas buat kebutuhanmu.'];
 const suffix=(a:string[])=>'\n\n'+uniq([...a,'#afiliasi']).join(' ');
 const shopee=Array.from({length:6},(_,i)=>{
  const s=suffix([identity,...next.slice(0,1),brand]);const prefix=['','Lihat ','Cek ','Pilihan ','Referensi ','Ide '][i];
  return clip(prefix+label,150-s.length)+s;
 });
 const instagram=intro.map((x,i)=>[x,i%2===0?suggestion:'','Cek link di bio, ya.'].filter(Boolean).join(' ') +suffix([identity]));
 const facebook=intro.map((x,i)=>[x,i%2===0?suggestion:'',endings[i]].filter(Boolean).join(' ')+suffix([identity,...next.slice(0,2),brand]));
 const tiktok=intro.map((x,i)=>x+' '+endings[i]+suffix([identity,...next.slice(0,1),brand]));
 // Keep specific tags first; rotate only the remaining relevant tags.
 const typeTag=tag(type),extras=next.filter(t=>t.toLowerCase()!==typeTag.toLowerCase()&&t!==brand);
 const comment=Array.from({length:6},(_,i)=>{const offset=i%Math.max(1,extras.length);return uniq([identity,typeTag,...extras.slice(offset),...extras.slice(0,offset),brand]).slice(0,10).join(' ');});
 return {shopee,comment,facebook,instagram,tiktok};
}
export function instagramComment(bank:string,caption:string){
 const used=new Set((caption.match(/#[\p{L}\p{N}_]+/gu)||[]).map(t=>t.toLowerCase()));
 return bank.split(/\s+/).filter(t=>!used.has(t.toLowerCase())).slice(0,3).join(' ');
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
