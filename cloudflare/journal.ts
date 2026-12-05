import config from '../config/public-project.json';
import {htmlEscape as esc,jsonScript,photoUrl,productUrl,validSlug,site} from '../lib/seo-content';
import {journalBlocks,journalMinutes,journalHref,journalSlugValid,type JournalArticle} from '../lib/journal';
import {readBoundedBody} from '../lib/bounded-body';
import {upstreamFetch} from './upstream';
type Item=Pick<JournalArticle,'id'|'slug'|'title'|'excerpt'|'topic'|'product_ids'|'published_at'|'updated_at'>&{body?:string};
type Product={id:string;slug:string;name:string;price:number;status:string;product_images:{id:string;position:number}[]};
const uuid=(s:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const columns='id,slug,title,excerpt,topic,product_ids,published_at,updated_at',pageSize=18,landing=site+'/journal',desc='Inspirasi fashion, panduan memilih bahan, ide padu padan dan rekomendasi produk OOTD.';
async function rows<T>(table:string,params:Record<string,string>,fetcher:typeof fetch):Promise<T[]>{
 const u=new URL(config.url+'/rest/v1/'+table);u.search=new URLSearchParams(params).toString();
 const backup=new URL(config.url+'/functions/v1/ootd-public/journal/'+(table==='products'?'products':params.slug?'article':params.select==='slug'?'sitemap':'list'));
 if(table==='products')backup.searchParams.set('ids',params.id.slice(4,-1));
 else if(params.slug)backup.searchParams.set('slug',params.slug.slice(3));
 else backup.searchParams.set('offset',params.offset??'0');
 let failure='network';
 for(const target of [u.href,backup.href]){
  try{
   const r=await fetcher(target,{headers:{apikey:config.publishableKey,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(5000)});
   if(!r.ok){failure='http_'+r.status;await r.body?.cancel().catch(()=>{});continue;}
   const bytes=await readBoundedBody(r,2*1024*1024);if(!bytes){failure='response_size';continue;}
   const data:unknown=JSON.parse(new TextDecoder().decode(bytes));if(!Array.isArray(data)){failure='response_shape';continue;}return data as T[];
  }catch(e){failure=e instanceof Error?e.name:'network';}
 }
 console.warn('ootd-journal: upstream_unavailable '+table+' '+failure);throw Error('journal_upstream');
}
const date=(v:string|null)=>v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('id-ID',{dateStyle:'long',timeZone:'Asia/Jakarta'}).format(new Date(v)):'';
const price=(n:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
const img=(p:Product)=>photoUrl([...p.product_images].sort((a,b)=>a.position-b.position)[0]?.id??'');
function cover(a:Item,products:Product[]){return a.product_ids.map(id=>products.find(p=>p.id===id)).find(p=>p&&img(p));}
async function related(items:Item[],fetcher:typeof fetch){
 const ids=[...new Set(items.flatMap(a=>a.product_ids).filter(uuid))];if(!ids.length)return [];
 try{return (await rows<Product>('products',{select:'id,slug,name,price,status,product_images(id,position)',id:'in.('+ids.join(',')+')',status:'in.(active,soldout)',limit:String(ids.length)},fetcher)).filter(p=>uuid(p.id)&&validSlug(p.slug)&&Array.isArray(p.product_images)&&['active','soldout'].includes(p.status));}catch{return [];}
}
const css=`*{box-sizing:border-box}html{color-scheme:light dark;--bg:#fbfaf8;--surface:#fff;--ink:#302b29;--muted:#6d625d;--line:#e6dfd8;--accent:#824f57;--soft:#f0e5dd}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 system-ui,sans-serif}a{color:inherit;text-decoration:none}a:hover{text-decoration:underline}a:focus-visible{outline:2px solid var(--accent);outline-offset:4px}.top{border-bottom:1px solid var(--line);background:var(--surface)}.nav{max-width:1120px;margin:auto;display:flex;align-items:center;justify-content:space-between;padding:14px 24px;gap:18px}.brand{font:800 23px/1 system-ui;letter-spacing:-.06em}.nav nav{display:flex;gap:20px;font-size:14px}.nav [aria-current]{font-weight:700;color:var(--accent)}main{max-width:1120px;margin:auto;padding:35px 24px 64px}.hero{border-bottom:1px solid var(--line);padding:10px 0 28px;margin-bottom:26px}.eyebrow{font-size:12px;text-transform:uppercase;letter-spacing:.16em;color:var(--accent);font-weight:700}h1,h2{font-family:Georgia,serif;letter-spacing:-.035em;line-height:1.18}h1{font-size:clamp(38px,6vw,66px);margin:12px 0}h2{font-size:28px;margin:12px 0}.intro{color:var(--muted);max-width:640px;margin:8px 0}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px 18px}.story{overflow:hidden;border:1px solid var(--line);border-radius:12px;background:var(--surface)}.cover{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;background:var(--soft)}.no-cover{display:grid;place-items:center;color:var(--accent);font-family:Georgia,serif;font-size:24px}.story-copy{padding:17px}.story h2{font-size:24px}.story p,.meta{color:var(--muted);font-size:14px}.back{font-size:14px;color:var(--accent)}.article{max-width:770px;margin:0 auto}.article h1{font-size:clamp(32px,5vw,52px)}.article .intro{font-size:19px}.article>.cover{margin:24px 0;aspect-ratio:16/9;border-radius:12px}.prose{font-size:17px;line-height:1.85;overflow-wrap:anywhere}.prose h2{margin:36px 0 10px;font-size:28px}.prose p{white-space:pre-line;margin:0 0 20px}.recommend{margin-top:40px;padding-top:20px;border-top:1px solid var(--line)}.pick{display:flex;align-items:center;gap:16px;padding:14px 0;border-bottom:1px solid var(--line)}.pick img,.pick .no-cover{width:98px;height:110px;object-fit:cover;border-radius:8px;flex:none}.pick span{display:block}.pick .meta{margin-top:4px}.footer{padding:24px;border-top:1px solid var(--line);text-align:center;font-size:13px;color:var(--muted)}.footer a{margin:0 8px}.paging{display:flex;gap:20px;margin-top:28px}.empty{padding:38px 0;color:var(--muted)}@media(max-width:750px){main{padding:24px 16px 48px}.nav{padding:14px 16px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.story-copy{padding:12px}.story h2{font-size:20px}.story p{font-size:13px}.article .intro{font-size:17px}}@media(max-width:420px){.grid{grid-template-columns:1fr}}@media(prefers-color-scheme:dark){html{--bg:#181615;--surface:#211e1d;--ink:#f4ebe5;--muted:#c4b7af;--line:#453b37;--accent:#e2a9b4;--soft:#3c2c2c}}`;
function layout(title:string,description:string,canonical:string,body:string,opts:{status?:number;image?:string;article?:Item;noindex?:boolean}={}){
 const status=opts.status??200,index=!opts.noindex&&(status===200||status===503);
 const schema=opts.article?{'@context':'https://schema.org','@type':'Article',headline:opts.article.title,description:opts.article.excerpt,datePublished:opts.article.published_at,dateModified:opts.article.updated_at,mainEntityOfPage:canonical,author:{'@type':'Organization',name:'OOTD',url:site},publisher:{'@type':'Organization',name:'OOTD',url:site},...(opts.image?{image:[opts.image]}:{})}:undefined;
 const html='<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><meta name="description" content="'+esc(description)+'"><meta name="robots" content="'+(index?'index,follow':'noindex,follow')+'"><link rel="canonical" href="'+esc(canonical)+'"><link rel="icon" href="/favicon.svg"><meta property="og:type" content="'+(opts.article?'article':'website')+'"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(canonical)+'">'+(opts.image?'<meta property="og:image" content="'+esc(opts.image)+'">':'')+(schema?'<script type="application/ld+json">'+jsonScript(schema)+'</script>':'')+'<style>'+css+'</style></head><body><header class="top"><div class="nav"><a class="brand" href="/" aria-label="OOTD beranda">OOTD.</a><nav aria-label="Navigasi utama"><a href="/">Etalase</a><a href="/journal" aria-current="page">Journal</a></nav></div></header><main>'+body+'</main><footer class="footer"><a href="/">Etalase</a><a href="/?halaman=tentang">Tentang Kami</a><a href="/?halaman=kebijakan-privasi">Privasi</a><a href="/?halaman=syarat-penggunaan">Ketentuan</a></footer></body></html>';
 return new Response(html,{status,headers:{'Content-Type':'text/html; charset=utf-8',...(!index?{'X-Robots-Tag':'noindex, follow'}:{}),...(status===503?{'Retry-After':'300'}:{})}});
}
const listParams=(params:Record<string,string>)=>({...params,status:'eq.published',published_at:'lte.'+new Date().toISOString()});
function coverMarkup(a:Item,products:Product[],lazy=true){const p=cover(a,products);return p?'<img class="cover" src="'+esc(img(p))+'" alt="'+esc(p.name)+'" width="770" height="480" '+(lazy?'loading="lazy"':'fetchpriority="high"')+' decoding="async">':'<div class="cover no-cover" aria-hidden="true">OOTD Journal</div>';}
export async function journalResponse(request:Request,fetcher:typeof fetch=upstreamFetch){
 const u=new URL(request.url),path=u.pathname.replace(/\/$/,'')||'/';let result:Response;
 try{
  if(path==='/journal/sitemap.xml'){
   const urls=[landing];for(let offset=0;offset<49000;offset+=500){const items=await rows<{slug:string}>('ootd_journal_articles',listParams({select:'slug',order:'slug.asc',limit:'500',offset:String(offset)}),fetcher);for(const item of items)if(journalSlugValid(item.slug))urls.push(site+journalHref(item.slug));if(items.length<500)break;}
   result=new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(url=>'<url><loc>'+esc(url)+'</loc></url>').join('')+'</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8'}});
  }else if(path==='/journal'){
   const raw=u.searchParams.get('page')??'1',page=/^[1-9][0-9]{0,2}$/.test(raw)?Number(raw):0;
   if(!page)result=layout('Halaman tidak ditemukan | OOTD',desc,landing,'<h1>Halaman tidak ditemukan</h1>',{status:404});
   else{
    const items=await rows<Item>('ootd_journal_articles',listParams({select:columns,order:'published_at.desc,id.asc',limit:String(pageSize+1),offset:String((page-1)*pageSize)}),fetcher);
    const visible=items.slice(0,pageSize).filter(a=>journalSlugValid(a.slug)),products=await related(visible,fetcher);
    const cards=visible.map(a=>'<article class="story"><a href="'+esc(journalHref(a.slug))+'">'+coverMarkup(a,products)+'<div class="story-copy"><span class="eyebrow">'+esc(a.topic)+'</span><h2>'+esc(a.title)+'</h2><p>'+esc(a.excerpt)+'</p><span class="meta">'+esc(date(a.published_at))+'</span></div></a></article>').join('');
    const body='<section class="hero"><span class="eyebrow">Fashion &amp; gaya hidup</span><h1>OOTD Journal</h1><p class="intro">'+esc(desc)+'</p></section>'+(cards?'<section class="grid" aria-label="Artikel terbaru">'+cards+'</section>':'<p class="empty">Belum ada artikel terbit. Temukan koleksi fashion pilihan di <a href="/">etalase OOTD</a>.</p>')+'<nav class="paging" aria-label="Halaman artikel">'+(page>1?'<a href="/journal'+(page>2?'?page='+(page-1):'')+'">← Sebelumnya</a>':'')+(items.length>pageSize?'<a href="/journal?page='+(page+1)+'">Berikutnya →</a>':'')+'</nav>';
    result=layout('OOTD Journal — Inspirasi Fashion',desc,landing+(page>1?'?page='+page:''),body,{status:page>1&&!visible.length?404:200,noindex:!visible.length});
   }
  }else{
   const slug=path.slice('/journal/'.length);const items=journalSlugValid(slug)?await rows<Item>('ootd_journal_articles',listParams({select:columns+',body',slug:'eq.'+slug,limit:'1'}),fetcher):[];
   const a=items[0];if(!a||!a.body)result=layout('Artikel tidak ditemukan | OOTD',desc,landing,'<a class="back" href="/journal">← Journal</a><h1>Artikel tidak ditemukan</h1>',{status:404});
   else{
    const products=await related([a],fetcher),p=cover(a,products),image=p?img(p):undefined;
    const picks=a.product_ids.map(id=>products.find(p=>p.id===id)).filter((p):p is Product=>!!p);
    const body='<article class="article"><a class="back" href="/journal">← Semua artikel</a><p class="eyebrow">'+esc(a.topic)+'</p><h1>'+esc(a.title)+'</h1><p class="intro">'+esc(a.excerpt)+'</p><p class="meta">Redaksi OOTD · '+esc(date(a.published_at))+' · '+journalMinutes(a.body)+' menit baca</p>'+(image?coverMarkup(a,products,false):'')+'<div class="prose">'+journalBlocks(a.body).map(b=>'<'+b.type+'>'+esc(b.text)+'</'+b.type+'>').join('')+'</div>'+(picks.length?'<section class="recommend"><h2>Pilihan produk OOTD</h2>'+picks.map(p=>'<a class="pick" href="'+esc(productUrl(p.slug))+'">'+(img(p)?'<img src="'+esc(img(p))+'" alt="'+esc(p.name)+'" width="98" height="110" loading="lazy">':'<span class="no-cover">OOTD</span>')+'<span><b>'+esc(p.name)+'</b><span class="meta">'+(p.status==='soldout'?'Stok habis':esc(price(p.price)))+'</span><span class="meta">Lihat detail →</span></span></a>').join('')+'<p class="meta">Tautan pembelian pada halaman produk dapat memberikan komisi kepada OOTD.</p></section>':'')+'</article>';
    result=layout(a.title+' | OOTD Journal',a.excerpt,site+journalHref(a.slug),body,{image,article:a});
   }
  }
 }catch{const canonical=path==='/journal'?landing:site+path;result=path==='/journal/sitemap.xml'?new Response('Sitemap sementara tidak tersedia',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Retry-After':'300'}}):layout('Journal sementara tidak tersedia | OOTD',desc,canonical,'<h1>Journal sementara tidak tersedia</h1><p>Coba kembali beberapa saat lagi.</p>',{status:503});}
 return request.method==='HEAD'?new Response(null,{status:result.status,headers:result.headers}):result;
}
