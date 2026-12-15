export type AnalyticsCounts={views:number;catalog_views:number;product_views:number;clicks:number};
export type AnalyticsDay=AnalyticsCounts&{day:string};
export type AnalyticsProduct={id:string;name:string;slug:string|null;category:string;marketplace:string;status:string;views:number;clicks:number};
export type AnalyticsReport={as_of:string;timezone:string;start_on:string;end_on:string;previous_start:string;previous_end:string;available_since:string|null;last_recorded_day:string|null;source:string|null;totals:AnalyticsCounts;previous:AnalyticsCounts;daily:AnalyticsDay[];sources:(AnalyticsCounts&{source:string})[];products:AnalyticsProduct[];product_count:number;categories:{name:string;views:number;clicks:number}[];marketplaces:{name:string;views:number;clicks:number}[]};
export const sourceLabels:Record<string,string>={direct:'Langsung',facebook:'Facebook',instagram:'Instagram',threads:'Threads',pinterest:'Pinterest',whatsapp:'WhatsApp',google:'Google',other:'Lainnya'};
export const marketplaceLabels:Record<string,string>={shopee:'Shopee',tokopedia:'Tokopedia',tiktok_shop:'TikTok Shop',lazada:'Lazada',unknown:'Tidak tersedia'};
export const number=new Intl.NumberFormat('id-ID');
export const percentage=(n:number)=>new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format(n)+'%';
export function todayJakarta(now=new Date()){return new Date(now.getTime()+7*3600000).toISOString().slice(0,10);}
export function shiftDay(day:string,n:number){return new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);}
export function dateLabel(day:string,full=false){return new Date(day+'T00:00:00Z').toLocaleDateString('id-ID',{timeZone:'UTC',day:'numeric',month:full?'long':'short',...(full?{year:'numeric'}:{})});}
export function rangeProblem(start:string,end:string,today=todayJakarta()){
 const valid=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(!valid(start)||!valid(end))return 'Isi tanggal mulai dan akhir yang valid.';
 if(start>end)return 'Tanggal mulai harus sebelum atau sama dengan tanggal akhir.';
 if(end>today)return 'Tanggal akhir tidak boleh melewati hari ini.';
 if(start<shiftDay(today,-365))return 'Data disimpan hingga satu tahun terakhir.';
 if((Date.parse(end)-Date.parse(start))/86400000>=90)return 'Pilih rentang maksimal 90 hari.';
 return '';
}
export const clickRatio=(clicks:number,views:number)=>views>0?clicks/views*100:null;
export function changeLabel(current:number,previous:number,available=true){if(!available)return 'Belum ada pembanding';if(previous===0)return current===0?'Tidak berubah':'Baru tercatat';const delta=(current-previous)/previous*100;return delta===0?'Tidak berubah':(delta>0?'+':'−')+percentage(Math.abs(delta));}
export function csvCell(value:unknown){let s=String(value??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
export function analyticsCsv(r:AnalyticsReport){
 const rows:unknown[][]=[['Analytics OOTD · Statistik situs'],['Sumber data','Agregat OOTD; bukan laporan Google Analytics'],['Zona waktu',r.timezone],['Dari',r.start_on,'Sampai',r.end_on],['Kanal',r.source?sourceLabels[r.source]??r.source:'Semua kanal'],['Laporan dibuat',r.as_of],[],['Ringkasan','Tampilan website','Tampilan etalase','Tampilan produk','Klik marketplace'],['Periode terpilih',r.totals.views,r.totals.catalog_views,r.totals.product_views,r.totals.clicks],['Periode sebelumnya',r.previous.views,r.previous.catalog_views,r.previous.product_views,r.previous.clicks],[],['Tanggal (WIB)','Tampilan website','Tampilan etalase','Tampilan produk','Klik marketplace'],...r.daily.map(d=>[d.day,d.views,d.catalog_views,d.product_views,d.clicks]),[],['Kanal','Tampilan website','Tampilan produk','Klik marketplace'],...r.sources.map(s=>[sourceLabels[s.source]??s.source,s.views,s.product_views,s.clicks]),[],['Produk','Kategori','Marketplace utama','Tampilan produk','Klik marketplace','Klik per tampilan (%)'],...r.products.map(p=>[p.name,p.category,marketplaceLabels[p.marketplace]??p.marketplace,p.views,p.clicks,clickRatio(p.clicks,p.views)?.toFixed(2)??'']),[],['Catatan','Tampilan bukan pengunjung unik. Klik bukan transaksi atau komisi. Marketplace adalah marketplace utama produk, bukan tujuan klik yang terukur. Rincian produk dibatasi 1.000 produk teratas; ringkasan mencakup semua data.']];
 return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
}
