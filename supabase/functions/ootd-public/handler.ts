const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hosts:Record<string,string[]>={lazada:['lazada.co.id','www.lazada.co.id','s.lazada.co.id','lzd.co'],shopee:['shopee.co.id','s.shopee.co.id','shope.ee'],tokopedia:['tokopedia.com','www.tokopedia.com','tk.tokopedia.com','tokopedia.link'],tiktok_shop:['shop.tiktok.com','vt.tiktok.com','vm.tiktok.com','www.tiktok.com']};
export function validDestination(value:string,market:string){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.pathname.length>1&&Object.hasOwn(hosts,market)&&hosts[market].includes(u.hostname);}catch{return false;}
}
const trafficSources=new Set(['direct','facebook','instagram','threads','pinterest','whatsapp','google','other']);
async function boundedEvent(req:Request){
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')??'')||!req.body)return null;
 const reader=req.body.getReader();let total=0;const chunks:Uint8Array[]=[];
 try{while(true){const r=await reader.read();if(r.done)break;total+=r.value.byteLength;if(total>512){await reader.cancel();return null;}chunks.push(r.value);}}finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
 try{return JSON.parse(new TextDecoder().decode(bytes)) as unknown;}catch{return null;}
}
async function trafficBody(req:Request){
 const v=await boundedEvent(req) as {kind?:string;slug?:string|null;source?:string}|null;
 try{
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!['kind','slug','source'].includes(k))||!['view','click'].includes(v.kind??'')||!trafficSources.has(v.source??'')||!(v.slug===null||typeof v.slug==='string'&&/^[a-z0-9][a-z0-9-]{0,240}$/.test(v.slug))||(v.kind==='click'&&v.slug===null))return null;
 return v as {kind:'view'|'click';slug:string|null;source:string};
 }catch{return null;}
}
export type JournalEvent={kind:'view'|'audio_start'|'audio_complete'|'product_click'|'lcp'|'inp_proxy'|'cls'|'audio_start_ms'|'audio_bytes';slug:string;source:string;product?:string;value?:number};
const journalKinds=new Set(['view','audio_start','audio_complete','product_click','lcp','inp_proxy','cls','audio_start_ms','audio_bytes']);
async function journalMetricBody(req:Request):Promise<JournalEvent|null>{
 const raw=await boundedEvent(req);
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const v=raw as Record<string,unknown>;
 if(Object.keys(v).some(k=>!['kind','slug','source','product','value'].includes(k))||typeof v.kind!=='string'||!journalKinds.has(v.kind)||typeof v.slug!=='string'||v.slug.length>160||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v.slug)||typeof v.source!=='string'||!trafficSources.has(v.source))return null;
 if(v.kind==='product_click'){if(typeof v.product!=='string'||! /^[a-z0-9][a-z0-9-]{0,249}$/.test(v.product))return null;}else if(v.product!==undefined)return null;
 const max=v.kind==='cls'?10000:v.kind==='audio_bytes'?10000000:['lcp','inp_proxy','audio_start_ms'].includes(v.kind)?120000:null;
 if(max===null?v.value!==undefined:typeof v.value!=='number'||!Number.isInteger(v.value)||v.value<0||v.value>max||(v.kind==='audio_bytes'&&v.value===0))return null;
 return v as JournalEvent;
}
export type Backend={
 journalMetric?(event:JournalEvent):Promise<boolean>;
 traffic?(kind:'view'|'click',slug:string|null,source:string):Promise<boolean>;
 photo(id:string):Promise<{product_id:string;url:string}|null>;
 cover(id:string):Promise<boolean>;
 product(slug:string):Promise<{affiliate_url:string;marketplace:string;marketplace_links?:Record<string,string>}|null>;
 sign(path:string,seconds:number):Promise<string|null>;
 seo?(offset:number,slug?:string):Promise<{slug:string;name?:string;note?:string;categories?:{slug:string;is_visible:boolean}|null;product_images?:{id:string;position:number}[]}[]>;
 journal?(mode:'list'|'article'|'sitemap',offset:number,slug?:string):Promise<{id?:string;slug:string;title?:string;excerpt?:string;topic?:string;product_ids?:string[];published_at?:string;updated_at?:string;body?:string;ootd_journal_audio_jobs?:{state:string;duration_seconds:number;article_revision:number}[]}[]>;
 journalAudio?(slug:string,revision:number):Promise<string|null>;
 journalProducts?(ids:string[]):Promise<{id:string;slug:string;name:string;price:number;status:string;category_id?:string;product_images:{id:string;position:number}[]}[]>;
};
export function handler(key:string,backend:Backend){
 return async(req:Request)=>{
  const origin=req.headers.get('origin');
  const headers:Record<string,string>={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Vary':'Origin'};
  if(origin==='https://ootd.web.id'){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Methods']='GET, POST, OPTIONS';headers['Access-Control-Allow-Headers']='apikey, content-type, authorization, x-client-info';}
  const json=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&origin!=='https://ootd.web.id')return json(403,{error:'Origin tidak diizinkan'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method==='POST'){
   const path=new URL(req.url).pathname;
   const journal=path.endsWith('/ootd-public/metrics/journal');
   if(!journal&&!path.endsWith('/ootd-public/metrics/event'))return json(405,{error:'Metode tidak diizinkan'});
   if(origin!=='https://ootd.web.id'||!key||req.headers.get('apikey')!==key)return json(403,{error:'Akses tidak diizinkan'});
   if(journal?!backend.journalMetric:!backend.traffic)return json(503,{error:'Statistik belum tersedia'});
   const ua=req.headers.get('user-agent')??'';
   if(!ua||/bot|crawler|spider|preview|headless|slurp|facebookexternalhit|curl|wget/i.test(ua)||req.headers.get('dnt')==='1'||req.headers.get('sec-gpc')==='1')return new Response(null,{status:204,headers});
   try{if(journal){const event=await journalMetricBody(req);if(!event)return json(400,{error:'Data statistik tidak valid'});await backend.journalMetric!(event);}else{const event=await trafficBody(req);if(!event)return json(400,{error:'Data statistik tidak valid'});await backend.traffic!(event.kind,event.slug,event.source);}
    return new Response(null,{status:204,headers});
   }catch{return json(503,{error:'Statistik sementara tidak tersedia'});}
  }
  if(req.method!=='GET')return json(405,{error:'Metode tidak diizinkan'});
  if(!key||req.headers.get('apikey')!==key)return json(401,{error:'Kunci publik diperlukan'});
  const u=new URL(req.url),parts=u.pathname.split('/').filter(Boolean);
  const root=parts.indexOf('ootd-public');
  if(root<0||parts.length!==root+3)return json(404,{error:'Tidak ditemukan'});
  const [action,id]=parts.slice(root+1);
  try{
   if(action==='foto'||action==='sampul'){
    if(!uuid.test(id))return json(404,{error:'Tidak ditemukan'});
    let path:string,seconds:number;
    if(action==='foto'){
     const image=await backend.photo(id);
     if(!image||!uuid.test(image.product_id)||image.url!==image.product_id+'/'+id+'-1080.webp')return json(404,{error:'Tidak ditemukan'});
     path=u.searchParams.get('size')==='small'?image.url.replace(/-1080\.webp$/,'-360.webp'):image.url;seconds=300;
    }else{
     if(!await backend.cover(id))return json(404,{error:'Tidak ditemukan'});
     path='outfit-covers/'+id+'.webp';seconds=120;
    }
    const signed=await backend.sign(path,seconds);
    return signed?json(200,{url:signed,expires_in:seconds}):json(404,{error:'Foto tidak tersedia'});
   }
   if(action==='seo'&&backend.seo){
    if(id==='sitemap'){
     const raw=u.searchParams.get('offset')??'0';if(!/^\d{1,5}$/.test(raw)||Number(raw)>49000||Number(raw)%500!==0)return json(400,{error:'Offset tidak valid'});
     const rows=await backend.seo(Number(raw));return json(200,rows.map(p=>({slug:p.slug,categories:p.categories?{slug:p.categories.slug,is_visible:p.categories.is_visible}:undefined,product_images:p.product_images?.map(i=>({id:i.id,position:i.position}))})));
    }
    if(id==='product'){
     const slug=u.searchParams.get('slug')??'';if(!/^[a-z0-9][a-z0-9-]{0,240}$/.test(slug))return json(400,{error:'Slug tidak valid'});
     const rows=await backend.seo(0,slug);return json(200,rows.map(p=>({slug:p.slug,name:p.name,note:p.note,product_images:p.product_images?.map(i=>({id:i.id,position:i.position}))??[]})));
    }
    return json(404,{error:'Tidak ditemukan'});
   }
   if(action==='journal'){
    if(id==='audio'&&backend.journalAudio){
     const slug=u.searchParams.get('slug')??'',rev=u.searchParams.get('revision')??'';if([...u.searchParams.keys()].some(k=>k!=='slug'&&k!=='revision')||u.searchParams.getAll('slug').length!==1||u.searchParams.getAll('revision').length!==1||slug.length>160||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||! /^(0|[1-9][0-9]{0,14})$/.test(rev))return json(400,{error:'Slug atau revisi tidak valid'});
     const url=await backend.journalAudio(slug,Number(rev));return url?json(200,{url}):json(404,{error:'Narasi tidak tersedia'});
    }
    if(id==='products'&&backend.journalProducts){
     const ids=(u.searchParams.get('ids')??'').split(',');
     if([...u.searchParams.keys()].some(k=>k!=='ids')||u.searchParams.getAll('ids').length!==1||ids.length<1||ids.length>95||ids.some(x=>!uuid.test(x))||new Set(ids).size!==ids.length)return json(400,{error:'Produk tidak valid'});
     const rows=await backend.journalProducts(ids);return json(200,rows.map(p=>({id:p.id,slug:p.slug,name:p.name,price:p.price,status:p.status,...(typeof p.category_id==='string'&&uuid.test(p.category_id)?{category_id:p.category_id}:{}),product_images:p.product_images.map(i=>({id:i.id,position:i.position}))})));
    }
    if(!backend.journal)return json(503,{error:'Journal belum tersedia'});
    if(id==='article'){
     const slug=u.searchParams.get('slug')??'';
     if([...u.searchParams.keys()].some(k=>k!=='slug')||u.searchParams.getAll('slug').length!==1||slug.length>160||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))return json(400,{error:'Slug tidak valid'});
     const rows=await backend.journal('article',0,slug);return json(200,rows.map(a=>({id:a.id,slug:a.slug,title:a.title,excerpt:a.excerpt,topic:a.topic,product_ids:a.product_ids,published_at:a.published_at,updated_at:a.updated_at,body:a.body,ootd_journal_audio_jobs:a.ootd_journal_audio_jobs})));
    }
    if(id==='list'||id==='sitemap'){
     const raw=u.searchParams.get('offset')??'0',offset=Number(raw);
     if([...u.searchParams.keys()].some(k=>k!=='offset')||u.searchParams.getAll('offset').length>1||!/^\d{1,5}$/.test(raw)||offset>49000||offset%(id==='list'?18:500)!==0)return json(400,{error:'Offset tidak valid'});
     const rows=await backend.journal(id,offset);
     return json(200,id==='sitemap'?rows.map(a=>({slug:a.slug,published_at:a.published_at,updated_at:a.updated_at})):rows.map(a=>({id:a.id,slug:a.slug,title:a.title,excerpt:a.excerpt,topic:a.topic,product_ids:a.product_ids,published_at:a.published_at,updated_at:a.updated_at,ootd_journal_audio_jobs:a.ootd_journal_audio_jobs})));
    }
    return json(404,{error:'Tidak ditemukan'});
   }
   if(action==='go'){
    if(!/^[a-z0-9][a-z0-9-]{0,250}$/i.test(id))return json(404,{error:'Tidak ditemukan'});
    const p=await backend.product(id);
    const market=u.searchParams.get('marketplace');
    if([...u.searchParams.keys()].some(k=>k!=='marketplace')||u.searchParams.getAll('marketplace').length>1||(market!==null&&!Object.hasOwn(hosts,market)))return json(400,{error:'Marketplace tidak valid'});
    const selected=market??p?.marketplace??'';
    const destination=p&&(selected===p.marketplace?p.affiliate_url:p.marketplace_links?.[selected]);
    return typeof destination==='string'&&validDestination(destination,selected)?json(200,{url:destination}):json(404,{error:'Produk tidak tersedia'});
   }
   return json(404,{error:'Tidak ditemukan'});
  }catch{return json(503,{error:'Layanan sementara tidak tersedia'});}
 };
}
