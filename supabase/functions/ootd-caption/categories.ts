export const categoryTaxonomy=[
 ['busana-muslim','Busana Muslim'],['dress','Dress'],['hijab','Hijab'],['atasan','Atasan'],['bawahan','Bawahan'],['outer','Outer'],['setelan','Setelan'],['tas','Tas'],['sepatu','Sepatu'],['aksesoris','Aksesoris'],['lainnya','Lainnya']
] as const;
export type CategorySlug=typeof categoryTaxonomy[number][0];
export function isCategorySlug(value:unknown):value is CategorySlug{return categoryTaxonomy.some(([slug])=>slug===value);}
export function fallbackCategory(name:string,note:string):CategorySlug{
 const rules:[CategorySlug,RegExp][]=[
 ['busana-muslim',/\b(?:abaya|gamis|kaftan|jubah|baju koko|kurta|sarung|mukena|busana muslim|baju muslim)\b/i],['hijab',/\b(?:hijab|pashmina|kerudung|khimar|bergo|jilbab)\b/i],['setelan',/\b(?:setelan|one set|oneset|two piece|co-ord)\b/i],['outer',/\b(?:outer|cardigan|jaket|blazer|coat|vest)\b/i],['bawahan',/\b(?:celana|kulot|rok|jeans|skirt|pants)\b/i],['atasan',/\b(?:blouse|blus|kemeja|kaos|tunik|shirt|sweater|atasan)\b/i],['dress',/\b(?:dress|gaun)\b/i],['tas',/\b(?:tas|handbag|tote|sling bag|backpack)\b/i],['sepatu',/\b(?:sepatu|sandal|sneakers|heels|loafers)\b/i],['aksesoris',/\b(?:aksesoris|aksesori|bros|kalung|gelang|anting|cincin|ikat pinggang)\b/i]];
 return rules.find(([,r])=>r.test(name))?.[0]??rules.find(([,r])=>r.test(note))?.[0]??'lainnya';
}
