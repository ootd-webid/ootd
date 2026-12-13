import {cleanCatalogIdentity,boundedIdentity} from './catalog-facts.ts';
import {naturalVoice,factBoundary,titleInstruction,descriptionInstruction,factTokens} from './content-policy.ts';
import {affiliateMarketplace,safeTitle} from './product-seo.ts';
import {cleanDescription} from './clean-description.ts';
import {contextualDraft} from './catalog-description.ts';
import {fallbackCategory,categoryTaxonomy,isCategorySlug} from './categories.ts';
import {fallbackAudience,isAudience} from './audience.ts';
export function importFacts(raw:string){
 const text=raw.normalize('NFC').trim();
 const links=[...new Set((raw.match(/https:\/\/[^\s<>"']+/gi)??[]).filter(x=>!!affiliateMarketplace(x)))];
 // Select one explicit price only. A range or several different prices needs review.
 const priceMatches=[...text.matchAll(/\b(?:Rp\s*|harga\s*:\s*)(\d{1,3}(?:\.\d{3})+|\d{1,10})(?!\d|[.,]\d)(?:\s*(ribu|rb|juta|jt))?/gi)];
 const values=[...new Set(priceMatches.map(m=>Number(m[1].replace(/\./g,''))*(m[2]?/^(juta|jt)$/i.test(m[2])?1000000:1000:1)).filter(n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647))];
 // A size/model range (e.g. peci 9-10-11 cm) is not a price range.
 const range=priceMatches.some(m=>/^\s*[-–—]\s*(?:Rp\s*)?\d/i.test(text.slice((m.index??0)+m[0].length))||/\d\s*(?:ribu|rb|jt|juta)?\s*[-–—]\s*$/i.test(text.slice(0,m.index??0)));
 return {links,price:!range&&values.length===1?values[0]:null};
}
// Evidence must be a contiguous quotation from the original admin paste.
export function verifiedImportFacts(raw:string,value:unknown):string[]{
 if(!Array.isArray(value))return [];
 const sourceText=productPasteText(raw);
 const source=' '+factTokens(sourceText).join(' ')+' ';
 // Do not let a truncated quote turn a negated attribute into a positive one.
 if(/\b(?:bukan|tidak|tanpa)\b/i.test(sourceText))return []; // manual review for negated specifications
 return [...new Set(value.slice(0,20).filter((x):x is string=>typeof x==='string'&&x.trim().length>=2&&x.length<=240&&!/https?:|www\.|#|\b(?:Rp\s*\d|voucher|gratis ongkir|best seller|ready stock|diskon|rating|terjual)\b/i.test(x)).map(x=>x.trim()).filter(x=>{const phrase=factTokens(x).join(' ');return !!phrase&&source.includes(' '+phrase+' ');}))];
}
export function productPasteText(raw:string){
 return raw.replace(/https?:\/\/[^\s<>"']+/gi,'').replace(/\b(?:dapatkan|beli|checkout|pesan|belanja)\s+(?:produk\s+ini\s+)?(?:di|melalui)\s+(?:shopee|tokopedia|tiktok\s*shop|lazada)(?:\s+sekarang)?[!. ]*/gi,'').replace(/\bdengan\s+harga\s+Rp\s*\d[\d.,]*(?:\s*(?:ribu|rb|jt|juta))?/gi,'').replace(/^\s*cek\s+/i,'').trim();
}
export const importPrompt=(raw:string)=>naturalVoice+' '+factBoundary+' Ekstrak SATU produk dari teks admin. Langkah 1: facts adalah daftar maksimal 20 kutipan fakta eksplisit persis dari data, setiap kutipan maksimal 240 karakter; pertahankan negasi dan kondisi lengkap. Abaikan rating, penjualan, voucher dan promosi. Langkah 2: '+titleInstruction+' Langkah 3: '+descriptionInstruction+' Gunakan facts saja untuk detail produk. Kategori '+JSON.stringify(categoryTaxonomy)+'; slug adalah kode kategori resmi, bukan URL produk. Segmen men, women, kids, unisex, unknown. JSON saja {"facts":[],"title":"","description":"","slug":"","audience":""}. Data: '+JSON.stringify(productPasteText(raw));
export function importedProduct(raw:string,value:unknown){
 const facts=importFacts(raw),o=value&&typeof value==='object'?value as Record<string,unknown>:{};
 const original=(productPasteText(raw).split(/\r?\n/).map(s=>s.trim()).find(s=>s&&!/^https?:|^Rp\s*\d|^harga\s*:|^link\s*:|^cek\s+di/i.test(s))??'').replace(/^(?:nama produk|judul|nama)\s*:\s*/i,'').slice(0,200);
 const cleaned=cleanCatalogIdentity(cleanDescription(original)).replace(/\bLebaran\b/gi,'').replace(/\s+/g,' ').trim();
 const fallback=boundedIdentity(cleaned,120);
 const evidence=verifiedImportFacts(raw,o.facts);
 const title=safeTitle(o.title,fallback,productPasteText(raw));
 const desc=typeof o.description==='string'&&evidence.length?contextualDraft(cleanDescription(o.description),evidence.join(' ')):null;
 const slug=isCategorySlug(o.slug)&&o.slug!=='lainnya'?o.slug:fallbackCategory(title,raw);
 const knownAudience=fallbackAudience(title,raw,slug);
 const audience=knownAudience!=='unknown'?knownAudience:isAudience(o.audience)?o.audience:'unknown';
 // Keep a factual, editable description even if the AI response is missing or rejected.
 const local=cleanDescription(productPasteText(raw)).split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!/^(?:harga|link|rating|terjual|voucher|diskon|stok)\s*[:：]/i.test(x)).join('\n').replace(/^(?:nama produk|judul|nama)\s*:\s*/i,'').replace(/[<>\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim();
 const fallbackDescription=boundedIdentity(local,2399).trim();
 const description=desc||fallbackDescription;
 return {title,description:description?(/[.!?]$/.test(description)?description:description+'.'):'',description_source:desc?'ai' as const:'local' as const,price:facts.price,link:facts.links.length===1?facts.links[0]:'',category:categoryTaxonomy.find(([s])=>s===slug)![1],audience};
}
