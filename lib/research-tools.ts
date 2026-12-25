export function mergeVariants(current:string[], incoming:string[]){
 const values=current.map(v=>v.trim()).filter(Boolean);
 const key=(v:string)=>v.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
 const seen=new Set(values.map(key));
 for(const value of incoming){
  const k=key(value);
  if(!k||seen.has(k)||/[,;\r\n]/.test(value))continue;
  seen.add(k);values.push(value.trim());
 }
 return values;
}

export function measurements(note:string){
 const rows:{label:string;cm:number;quote:string}[]=[];
 for(const raw of note.split(/[\n|]/)){
  const quote=raw.replace(/\*/g,'').trim();
  if(!quote||quote.length>200||/±|perkiraan|sekitar|estimasi|sampai|hingga/i.test(quote))continue;
  const m=/(lingkar dada|panjang baju|panjang rok|panjang lengan|lingkar pinggang|lebar bahu)(?:\s*\([a-z]+\))?\s*:?\s*(\d{1,3}(?:[.,]\d+)?)\s*cm\b/i.exec(quote);
  if(!m)continue;
  const cm=Number(m[2].replace(',','.'));
  if(cm>0&&cm<=300&&!rows.some(r=>r.quote===quote))rows.push({label:m[1],cm,quote});
 }
 return rows.slice(0,15);
}
