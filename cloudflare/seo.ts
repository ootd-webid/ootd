import {brandDescription,brandSeoTitle,brandSiteName} from '../lib/brand-mark';
import config from '../config/public-project.json';
import {cleanDescription} from '../supabase/functions/ootd-caption/clean-description';
import {cardTitle} from '../lib/storefront-labels';
import {upstreamFetch} from './upstream';
import {renderSeoCatalog,brandIdentitySchema,type SeoCatalog} from './seo-render';
import {site,validSlug,htmlEscape as esc,productUrl,jsonScript,photoUrl} from '../lib/seo-content';
export {validSlug} from '../lib/seo-content';
const description=brandDescription,title=brandSeoTitle;
const info:Record<string,string>={'tentang':'Tentang Kami','kebijakan-privasi':'Kebijakan Privasi','syarat-penggunaan':'Syarat Penggunaan','kontak':'Kontak'};
const infoDescriptions:Record<string,string>={
 'tentang':'Kenali Outfit Of The Deen (OOTD), platform kurasi modest fashion. Wear Your Values. — inspirasi berpakaian selaras dengan nilai kehidupan.',
 'kebijakan-privasi':'Baca bagaimana OOTD menangani data penggunaan, pilihan privasi, dan pemrosesan kata pencarian.',
 'syarat-penggunaan':'Ketentuan penggunaan etalase OOTD dan informasi tentang transaksi yang berlangsung di marketplace.',
 'kontak':'Hubungi OOTD untuk pertanyaan, koreksi informasi produk, laporan tautan rusak, atau kerja sama.',
};
type Row={slug:string;categories?:{slug:string;is_visible:boolean}|null;name?:string;note?:string;product_images?:{id:string;position:number}[]};
async function products(params:Record<string,string>,fetcher:typeof fetch){
 const u=new URL(config.url+'/rest/v1/products');u.search=new URLSearchParams({...params,status:'in.(active,soldout)'}).toString();
 let failure='network';
 for(let attempt=0;attempt<2;attempt++){
  try{
   const fallback=new URL(config.url+'/functions/v1/ootd-public/seo/'+(params.slug?'product':'sitemap'));
   fallback.search=new URLSearchParams(params.slug?{slug:params.slug.slice(3)}:{offset:params.offset??'0'}).toString();
   const r=await fetcher(attempt===0?u.href:fallback.href,{headers:{apikey:config.publishableKey,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(5000)});
   if(!r.ok){failure='http_'+r.status;await r.body?.cancel();continue;}
   const rows:unknown=await r.json();if(!Array.isArray(rows)){failure='invalid_response';break;}return rows as Row[];
  }catch(e){failure=e instanceof Error?e.name:'network';}
 }
 // Never log URLs, keys, headers, or product content.
 console.warn('ootd-seo: catalog_fetch_failed '+failure);throw Error('catalog unavailable');
}
type SitemapCache=Pick<Cache,'match'|'put'>;
export async function sitemap(fetcher:typeof fetch=upstreamFetch,cache?:SitemapCache){
 const key=new Request(site+'/sitemap.xml');
 try{const hit=await cache?.match(key);if(hit?.ok)return hit;}catch{}

 try{const urls=new Map<string,string[]>([site+'/',...Object.keys(info).map(x=>site+'/?halaman='+x)].map(u=>[u,[]]));
 for(let offset=0;offset<49000;offset+=500){
  const rows=await products({
   select:'slug,product_images(id,position),categories!inner(slug,is_visible)',
   'categories.is_visible':'eq.true',
   order:'slug.asc',offset:String(offset),limit:'500',
  },fetcher);
  for(const row of rows){
   if(typeof row.slug!=='string'||!validSlug(row.slug)||row.categories?.is_visible===false)continue;
   urls.set(productUrl(row.slug),[...new Set((row.product_images??[]).map(p=>photoUrl(p.id)).filter(Boolean))].slice(0,12));
   const category=row.categories;
   if(category?.is_visible&&typeof category.slug==='string'&&validSlug(category.slug)&&category.slug!=='tersimpan'){
    urls.set(site+'/?kategori='+encodeURIComponent(category.slug),[]);
   }
  }
  if(rows.length<500)break;
 }
 const result=new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">'+[...urls].map(([u,images])=>'<url><loc>'+esc(u)+'</loc>'+images.map(i=>'<image:image><image:loc>'+esc(i)+'</image:loc></image:image>').join('')+'</url>').join('')+'</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=60'}});
 if(cache)try{await cache.put(key,result.clone());}catch{}
 return result;
 }catch{return new Response('Sitemap sementara tidak tersedia',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Retry-After':'300'}});}
}
export async function publicMetadata(response:Response,u:URL,method:string,fetcher:typeof fetch=upstreamFetch,loadCatalog?:(slug:string|null,category?:string)=>Promise<SeoCatalog>,loadInfo?:(page:string)=>Promise<string|null>){
 if(!response.ok)return response;
 let t=title,d=description,canonical=site+'/',image=site+'/brand-social.png',index=true,status=200;
 const page=u.searchParams.get('halaman')||null;
 const slug=page?null:u.searchParams.get('produk');
 const category=u.searchParams.get('kategori');
 const routeKeys=['halaman','produk','outfit'];
 const selectedRouteCount=routeKeys.reduce((count,key)=>count+u.searchParams.getAll(key).length,0);
 let rendered:ReturnType<typeof renderSeoCatalog>|undefined;
 let infoHtml:string|null=null;
 // Recognized attribution parameters must preserve the landing content and its clean canonical.
 const attribution=['src','utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id','gclid','gbraid','wbraid','fbclid','msclkid','ttclid'];
 const routeKey=page?'halaman':slug!==null?'produk':category!==null?'kategori':null;
 const plainRoute=[...u.searchParams.keys()].every(k=>k===routeKey||attribution.includes(k))&&(!routeKey||u.searchParams.getAll(routeKey).length===1);
 const plainHome=slug===null&&page===null&&[...u.searchParams.keys()].every(k=>attribution.includes(k));
 const plainCategory=slug===null&&page===null&&category!==null&&category!=='tersimpan'&&validSlug(category)&&u.searchParams.getAll('kategori').length===1&&[...u.searchParams.keys()].every(k=>k==='kategori'||attribution.includes(k));
 // The same prerender is served to every visitor; no user-agent specific content.
 // Keep the legacy metadata path for callers without the production catalog loader.
 if(loadCatalog&&((slug!==null&&validSlug(slug)&&page===null)||plainHome||plainCategory)){
  try{
   const data=await loadCatalog(slug,plainCategory?category!:undefined);
   rendered=renderSeoCatalog(data,slug,plainCategory?category:null);
   t=rendered.title;d=rendered.description;image=rendered.image;status=rendered.status;index=status===200&&(!('index' in rendered)||rendered.index!==false);canonical=slug?productUrl(slug):plainCategory?site+'/?kategori='+encodeURIComponent(category!):site+'/';
  }catch{
   // A transient data outage is not a deleted product. Return retryable 503 without a noindex directive.
   status=503;canonical=slug?productUrl(slug):plainCategory?site+'/?kategori='+encodeURIComponent(category!):site+'/';
  }
 }else if(slug!==null){if(!validSlug(slug)){index=false;status=404;}else try{const rows=await products({select:'slug,name,note,product_images(id,position)',slug:'eq.'+slug,limit:'1'},fetcher);const p=rows[0];if(!p){index=false;status=404;}else{t=cardTitle(String(p.name??'Produk'))+' | OOTD';d=cleanDescription(String(p.note??'')).replace(/\s+/g,' ').trim().slice(0,160)||description;canonical=productUrl(slug);const photo=[...(p.product_images??[])].sort((a,b)=>a.position-b.position)[0];if(photo&&/^[a-f0-9-]{36}$/i.test(photo.id))image=site+'/thumb/'+photo.id;}}catch{status=503;canonical=productUrl(slug);}
 }else if(page!==null){
  if(Object.hasOwn(info,page)){
   t=info[page]+' | OOTD';canonical=site+'/?halaman='+page;
   d=infoDescriptions[page];
   if(loadInfo){try{infoHtml=await loadInfo(page);if(!infoHtml)status=503;}catch{status=503;}}
  }else{index=false;status=404;}
 }
 else if([...u.searchParams.keys()].some(k=>!attribution.includes(k)))index=false;
 // Match the UI route on mixed URLs while keeping them out of the index.
 if(status!==503&&(selectedRouteCount>1||!plainRoute))index=false;
 // On transient failures do not attach a persistent exclusion directive.
 if(status===503)index=true;
 const headers=new Headers(response.headers);headers.delete('Content-Length');headers.delete('Content-Encoding');headers.delete('ETag');if(!index)headers.set('X-Robots-Tag','noindex, follow');else headers.delete('X-Robots-Tag');if(status===503){headers.set('X-OOTD-Metadata-Status','unavailable');headers.set('Retry-After','300');}
 if(method==='HEAD')return new Response(null,{status,headers});
 const markup='<title>'+esc(t)+'</title><meta name="description" content="'+esc(d)+'"><meta name="robots" content="'+(index?'index,follow':'noindex,follow')+'"><link rel="canonical" href="'+esc(canonical)+'"><meta property="og:type" content="website"><meta property="og:site_name" content="'+esc(brandSiteName)+'"><meta property="og:title" content="'+esc(t)+'"><meta property="og:description" content="'+esc(d)+'"><meta property="og:url" content="'+esc(canonical)+'"><meta property="og:image" content="'+esc(image)+'"><meta name="twitter:card" content="'+(image.endsWith('/brand-social.png')||(rendered&&slug&&rendered.status===200)?'summary_large_image':'summary')+'">'+(rendered?.schema?'<script type="application/ld+json">'+rendered.schema+'</script>':plainHome&&index?'<script type="application/ld+json">'+brandIdentitySchema()+'</script>':'');
 // Strip only controlled SEO tags in the head, retaining verification, PWA and analytics.
 let html=(await response.text()).replace(/<head\b[^>]*>[\s\S]*?<\/head>/i,head=>head
  .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi,'')
  .replace(/<link\b[^>]*>/gi,tag=>/\brel\s*=\s*(?:"canonical"|'canonical'|canonical(?=\s|\/?>))/i.test(tag)?'':tag)
  .replace(/<meta\b[^>]*>/gi,tag=>/\b(?:name|property)\s*=\s*(?:"(?:description|robots|googlebot|og:[^"]+|twitter:[^"]+)"|'(?:description|robots|googlebot|og:[^']+|twitter:[^']+)'|(?:description|robots|googlebot|og:[^\s>]+|twitter:[^\s>]+)(?=\s|\/?>))/i.test(tag)?'':tag)
  .replace(/<\/head>/i,()=>markup+'</head>'));
 if(rendered){const body=rendered.body,seed=rendered.seed?'<script id="ootd-initial-catalog" type="application/json">'+jsonScript(rendered.seed)+'</script>':'';html=html.replace('<div id="root"></div>',()=>'<div id="root">'+body+'</div>'+seed);}
 if(infoHtml)html=html.replace('<div id="root"></div>',()=>'<div id="root">'+infoHtml+'</div>');
 return new Response(html,{status,headers});
}

// A bounded, last-known-public build snapshot is a fallback only when both live paths fail.
export async function sitemapSnapshot(response:Response,now=Date.now()){
 try{if(!response.ok)return null;const data=await response.json() as {generated_at:number;xml:string};
 if(!Number.isFinite(data.generated_at)||data.generated_at>now||now-data.generated_at>86400000||typeof data.xml!=='string'||!data.xml.startsWith('<?xml version="1.0" encoding="UTF-8"?><urlset ')||!data.xml.endsWith('</urlset>'))return null;
 return new Response(data.xml,{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=60','X-OOTD-Sitemap-Source':'build-snapshot'}});
 }catch{return null;}
}
