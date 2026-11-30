import config from '../config/public-project.json';
const site='https://ootd.web.id',description='Kurasi fashion wanita, pria, anak, dan aksesori pilihan dari berbagai marketplace.',title='OOTD — Temukan Gaya Terbaikmu';
const info:Record<string,string>={'tentang':'Tentang Kami','kebijakan-privasi':'Kebijakan Privasi','syarat-penggunaan':'Syarat Penggunaan','kontak':'Kontak'};
export const validSlug=(s:string)=>/^[a-z0-9][a-z0-9-]{0,240}$/.test(s);
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const productUrl=(slug:string)=>site+'/?produk='+encodeURIComponent(slug);
type Row={slug:string;name?:string;note?:string;product_images?:{id:string;position:number}[]};
async function products(params:Record<string,string>,fetcher:typeof fetch){
 const u=new URL(config.url+'/rest/v1/products');u.search=new URLSearchParams({...params,status:'in.(active,soldout)'}).toString();
 const r=await fetcher(u,{headers:{apikey:config.publishableKey},redirect:'error',signal:AbortSignal.timeout(5000)});
 if(!r.ok)throw Error('catalog unavailable');const rows=await r.json();if(!Array.isArray(rows))throw Error('invalid catalog');return rows as Row[];
}
export async function sitemap(fetcher:typeof fetch=fetch){
 try{const urls=[site+'/',...Object.keys(info).map(x=>site+'/?halaman='+x)];
 for(let offset=0;offset<49000;offset+=500){const rows=await products({select:'slug',order:'slug.asc',offset:String(offset),limit:'500'},fetcher);for(const row of rows)if(typeof row.slug==='string'&&validSlug(row.slug))urls.push(productUrl(row.slug));if(rows.length<500)break;}
 return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(u=>'<url><loc>'+esc(u)+'</loc></url>').join('')+'</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=300'}});
 }catch{return new Response('Sitemap sementara tidak tersedia',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Retry-After':'300'}});}
}
export async function publicMetadata(response:Response,u:URL,method:string,fetcher:typeof fetch=fetch){
 if(!response.ok)return response;
 let t=title,d=description,canonical=site+'/',image=site+'/favicon-48.png',index=true,status=200;
 const slug=u.searchParams.get('produk'),page=u.searchParams.get('halaman');
 if(slug!==null){if(!validSlug(slug)){index=false;status=404;}else try{const rows=await products({select:'slug,name,note,product_images(id,position)',slug:'eq.'+slug,limit:'1'},fetcher);const p=rows[0];if(!p){index=false;status=404;}else{t=String(p.name??'Produk')+' | OOTD';d=String(p.note??'').replace(/\s+/g,' ').trim().slice(0,160)||description;canonical=productUrl(slug);const photo=[...(p.product_images??[])].sort((a,b)=>a.position-b.position)[0];if(photo&&/^[a-f0-9-]{36}$/i.test(photo.id))image=site+'/thumb/'+photo.id;}}catch{index=false;status=503;}
 }else if(page!==null){if(Object.hasOwn(info,page)){t=info[page]+' | OOTD';canonical=site+'/?halaman='+page;}else{index=false;status=404;}}
 else if([...u.searchParams.keys()].some(k=>!['src','utm_source','utm_medium','utm_campaign','utm_content','utm_term'].includes(k)))index=false;
 const headers=new Headers(response.headers);headers.delete('Content-Length');headers.delete('Content-Encoding');headers.delete('ETag');if(!index)headers.set('X-Robots-Tag','noindex, follow');else headers.delete('X-Robots-Tag');if(status===503)headers.set('Retry-After','60');
 if(method==='HEAD')return new Response(null,{status,headers});
 const markup='<title>'+esc(t)+'</title><meta name="description" content="'+esc(d)+'"><meta name="robots" content="'+(index?'index,follow':'noindex,follow')+'"><link rel="canonical" href="'+esc(canonical)+'"><meta property="og:type" content="website"><meta property="og:site_name" content="OOTD"><meta property="og:title" content="'+esc(t)+'"><meta property="og:description" content="'+esc(d)+'"><meta property="og:url" content="'+esc(canonical)+'"><meta property="og:image" content="'+esc(image)+'"><meta name="twitter:card" content="summary">';
 const html=(await response.text()).replace(/<title>[^<]*<\/title>/i,'').replace(/<meta name="robots" content="[^"]*">/i,'').replace('</head>',markup+'</head>');
 return new Response(html,{status,headers});
}
