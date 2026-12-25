export function cardTitle(name:string){
  const firstPart=name.split(/\s+\|\s+/)[0].trim();
  const compact=firstPart.replace(/^LORRA BLOUSE Atasan Pleated Baju Wanita Terbaru Kekinian Knit Mix.*$/i,'Lorra Blouse Pleated Knit Mix')
    .replace(/^(?:Cek|Check out)\s+/i,'')
    .replace(/^Celana (.+?) Pants Kulot Palazzo(?: Highwaist)?(?: Panjang)?(?: Wanita)?$/i,'Kulot Palazzo $1')
    .trim();
  return compact||name;
}

export function shelfTitle(title:string){
  return ['Temukan Gaya Terbaikmu','Discover Your Everyday Style.','Wear Your Values.'].includes(title)?'Etalase OOTD':title;
}
