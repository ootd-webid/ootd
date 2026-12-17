// Only explicit size labels in the current draft. Do not infer stock or convert cm to clothing sizes.
export function catalogSizes(note:string){
 const found=new Map<string,{value:string;quote:string}>();
 for(const line of note.split(/\r?\n/)){
  const quote=line.replace(/\*/g,'').trim();
  if(!quote||quote.length>300||/tidak tersedia|habis|sold out|ulasan|contoh|https?:/i.test(quote))continue;
  const label=/^(?:ukuran\s*:\s*)?(all\s?size(?: dewasa| fit to X{0,4}L)?|standar|super jumbo|jumbo)(?=\s*(?:[:—]|\(estimasi BB|$))/i.exec(quote)?.[1]
   ?? (/\d+\s*cm/i.test(quote)?/\((all\s?size fit to X{0,4}L)\)/i.exec(quote)?.[1]:undefined);
  if(label&&!found.has(label.toLowerCase()))found.set(label.toLowerCase(),{value:label,quote});
 }
 return [...found.values()].slice(0,10);
}
