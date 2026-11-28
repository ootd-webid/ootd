import {z} from 'zod';
export const PRODUCT_PAGE_SIZE=50;
export function adminProductFilters(raw:Record<string,unknown>){
  const status=typeof raw.status==='string'&&['draft','active','hidden','soldout','sampah'].includes(raw.status)?raw.status:'';
  const order=typeof raw.urut==='string'&&['nama','harga','harga-tinggi','baru'].includes(raw.urut)?raw.urut:'nama';
  const category=z.uuid().safeParse(raw.kategori);
  const page=typeof raw.halaman==='string'?Number.parseInt(raw.halaman,10):1;
  return {status,urut:order,kategori:category.success?category.data:'',q:typeof raw.q==='string'?raw.q.trim().slice(0,200):'',halaman:String(Math.max(1,Math.min(100000,page||1))),hasil:raw.hasil==='tersimpan'?'tersimpan':''};
}
export function moveItem(ids:string[],from:number,to:number){
  if(from<0||to<0||from>=ids.length||to>=ids.length||from===to)return ids;
  const next=[...ids];const [item]=next.splice(from,1);next.splice(to,0,item);return next;
}
export function metricsPeriod(value:unknown){
  const days=Number(value);return [7,30,90].includes(days)?days:30;
}
export function dailySeries(rows:{event_date:string;total:number}[],days:number,now=new Date()){
  const totals=new Map(rows.map(row=>[row.event_date,Number(row.total)]));
  return Array.from({length:days},(_,i)=>{
    const date=new Date(now);date.setUTCDate(date.getUTCDate()-(days-1-i));
    const event_date=date.toISOString().slice(0,10);
    return {event_date,total:totals.get(event_date)??0};
  });
}
