// Conservative, deterministic cleaning: keep product facts, remove copied marketplace promotion.
export function cleanDescription(value:string):string{
 return value.normalize('NFC')
 .replace(/\\n/g,'\n')
 .replace(/(?:https?:\/\/|www\.)[^\s<>"']+/gi,'')
 .replace(/\b(?:dapatkan|beli|checkout|pesan|belanja)\s+(?:produk\s+ini\s+)?(?:di|melalui)\s+(?:shopee|tokopedia|tiktok\s*shop|lazada)(?:\s+sekarang)?[!. ]*/gi,'')
 .replace(/\b(?:dengan\s+harga|harga\s+(?:promo|normal|diskon)|harga)\s*:?\s*Rp\s*\d[\d.,]*(?:\s*(?:ribu|rb|jt|juta))?/gi,'')
 .replace(/\bRp\s*\d[\d.,]*(?:\s*(?:ribu|rb|jt|juta))?/gi,'')
 .replace(/(^|\s)#[\p{L}\p{N}_-]+/gu,'$1')
 .replace(/^\s*cek\s+/gim,'')
 .replace(/\b(?:viral\s+terbaru\s+20\d{2}|viral|best\s*seller|gratis\s+ongkir)\b/gi,'')
 .replace(/[ \t]+/g,' ')
 .replace(/ +([,.!?])/g,'$1')
 .replace(/\s*\n\s*/g,'\n')
 .replace(/^[\s.,;:!|-]+|[\s.,;:!|-]+$/g,'')
 .trim();
}
