const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hosts:Record<string,string[]>={shopee:['shopee.co.id','s.shopee.co.id','shope.ee'],tokopedia:['tokopedia.com','www.tokopedia.com','tk.tokopedia.com','tokopedia.link'],tiktok_shop:['shop.tiktok.com','vt.tiktok.com','vm.tiktok.com','www.tiktok.com']};
export function validDestination(value:string,market:string){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.pathname.length>1&&Object.hasOwn(hosts,market)&&hosts[market].includes(u.hostname);}catch{return false;}
}
export type Backend={
 photo(id:string):Promise<{product_id:string;url:string}|null>;
 cover(id:string):Promise<boolean>;
 product(slug:string):Promise<{affiliate_url:string;marketplace:string}|null>;
 sign(path:string,seconds:number):Promise<string|null>;
 seo?(offset:number,slug?:string):Promise<{slug:string;name?:string;note?:string;product_images?:{id:string;position:number}[]}[]>;
};
export function handler(key:string,backend:Backend){
 return async(req:Request)=>{
  const origin=req.headers.get('origin');
  const headers:Record<string,string>={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Vary':'Origin'};
  if(origin==='https://ootd.web.id'){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Methods']='GET, OPTIONS';headers['Access-Control-Allow-Headers']='apikey, content-type, authorization, x-client-info';}
  const json=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&origin!=='https://ootd.web.id')return json(403,{error:'Origin tidak diizinkan'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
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
     const rows=await backend.seo(Number(raw));return json(200,rows.map(p=>({slug:p.slug})));
    }
    if(id==='product'){
     const slug=u.searchParams.get('slug')??'';if(!/^[a-z0-9][a-z0-9-]{0,240}$/.test(slug))return json(400,{error:'Slug tidak valid'});
     const rows=await backend.seo(0,slug);return json(200,rows.map(p=>({slug:p.slug,name:p.name,note:p.note,product_images:p.product_images?.map(i=>({id:i.id,position:i.position}))??[]})));
    }
    return json(404,{error:'Tidak ditemukan'});
   }
   if(action==='go'){
    if(!/^[a-z0-9][a-z0-9-]{0,250}$/i.test(id))return json(404,{error:'Tidak ditemukan'});
    const p=await backend.product(id);
    return p&&validDestination(p.affiliate_url,p.marketplace)?json(200,{url:p.affiliate_url}):json(404,{error:'Produk tidak tersedia'});
   }
   return json(404,{error:'Tidak ditemukan'});
  }catch{return json(503,{error:'Layanan sementara tidak tersedia'});}
 };
}
