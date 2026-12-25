import {brandIcon} from '../lib/brand-icons';
import {brandMark,brandSymbol,brandSiteName,brandName,brandTagline} from '../lib/brand-mark';
import config from '../config/public-project.json';
import {htmlEscape as esc,jsonScript,photoUrl,productUrl,validSlug,site} from '../lib/seo-content';
import {journalBlocks,journalMinutes,journalHref,journalSlugValid,relatedJournal,type JournalArticle} from '../lib/journal';
import {readBoundedBody} from '../lib/bounded-body';
import {upstreamFetch} from './upstream';
type Item=Pick<JournalArticle,'id'|'slug'|'title'|'excerpt'|'topic'|'product_ids'|'published_at'|'updated_at'>&{body?:string;ootd_journal_audio_jobs?:{state:string;duration_seconds:number;article_revision:number}[]};
type Product={id:string;slug:string;name:string;price:number;status:string;category_id?:string;product_images:{id:string;position:number}[]};
const uuid=(s:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const columns='id,slug,title,excerpt,topic,product_ids,published_at,updated_at,ootd_journal_audio_jobs(state,duration_seconds,article_revision)',pageSize=18,landing=site+'/journal',desc='Inspirasi fashion, panduan memilih bahan, ide padu padan dan rekomendasi produk OOTD.';
async function rows<T>(table:string,params:Record<string,string>,fetcher:typeof fetch):Promise<T[]>{
 const u=new URL(config.url+'/rest/v1/'+table);u.search=new URLSearchParams(params).toString();
 const backup=new URL(config.url+'/functions/v1/ootd-public/journal/'+(table==='products'?'products':params.slug?'article':(params.select==='slug'||params.select==='slug,published_at,updated_at')?'sitemap':'list'));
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
 const ids=[...new Set(items.flatMap(a=>Array.isArray(a.product_ids)?a.product_ids:[]).filter(uuid))].slice(0,95);if(!ids.length)return [];
 try{return (await rows<Product>('products',{select:'id,slug,name,price,status,category_id,product_images(id,position)',id:'in.('+ids.join(',')+')',status:'in.(active,soldout)',limit:String(ids.length)},fetcher)).filter(p=>uuid(p.id)&&validSlug(p.slug)&&Array.isArray(p.product_images)&&['active','soldout'].includes(p.status));}catch{return [];}
}
const css=`*{box-sizing:border-box}html{--muted:var(--mute);--soft:var(--t1)}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 system-ui,sans-serif}a{color:inherit;text-decoration:none}a:hover{text-decoration:underline}a:focus-visible{outline:2px solid var(--accent);outline-offset:4px}.top{border-bottom:1px solid var(--line);background:var(--surface)}.nav{max-width:1120px;margin:auto;display:flex;align-items:center;justify-content:space-between;padding:6px 24px;gap:18px}.brand{font:inherit;letter-spacing:normal}.nav nav{display:flex;gap:20px;font-size:14px}.nav [aria-current]{font-weight:700;color:var(--accent)}main{max-width:1120px;margin:auto;padding:20px 24px 44px}.hero{border-bottom:1px solid var(--line);padding:0 0 14px;margin-bottom:16px}.hero h1{font-size:clamp(26px,3vw,36px);margin:5px 0;font-weight:600;letter-spacing:-.025em}.hero .eyebrow{font-size:10px;letter-spacing:.1em}.hero .intro{max-width:none;font-size:13px;line-height:1.45;margin:4px 0 0}.eyebrow{font-size:12px;text-transform:uppercase;letter-spacing:.16em;color:var(--accent);font-weight:700}h1,h2{font-family:Georgia,serif;letter-spacing:-.035em;line-height:1.18}h1{font-size:clamp(38px,6vw,66px);margin:12px 0}h2{font-size:28px;margin:12px 0}.intro{color:var(--muted);max-width:640px;margin:8px 0}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;align-items:start}.story{min-width:0;overflow:hidden;border:1px solid var(--line);border-radius:10px;background:var(--surface)}.story>a{display:block}.story>a:hover{text-decoration:none}.story>a:hover h2{color:var(--accent)}.story .cover{height:auto;aspect-ratio:16/10;max-height:160px;object-position:center}.story .no-cover{font-size:18px}.story .eyebrow{font-size:10px;letter-spacing:.08em}.story .meta{font-size:11px}.cover{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;background:var(--soft)}.no-cover{display:grid;place-items:center;color:var(--accent);font-family:Georgia,serif;font-size:24px}.story-copy{padding:10px 12px}.story h2{font-family:system-ui,sans-serif;font-size:16px;font-weight:650;letter-spacing:-.015em;line-height:1.35;margin:5px 0 6px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}.story p,.meta{color:var(--muted);font-size:14px}.story p{font-size:12px;line-height:1.45;margin:0 0 7px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}.back{font-size:13px;color:var(--accent);display:inline-flex;align-items:center;min-height:32px}.article{max-width:840px;margin:0 auto}.article-head{display:flex;flex-direction:column;gap:5px;margin:6px 0 18px;padding-bottom:16px;border-bottom:1px solid var(--line);align-items:stretch}.article-head .eyebrow{grid-area:topic;font-size:10px;letter-spacing:.1em;margin:0}.article-head h1{grid-area:title;font-family:system-ui,sans-serif;font-size:clamp(22px,2.2vw,28px);font-weight:700;line-height:1.28;letter-spacing:-.025em;margin:0;overflow-wrap:anywhere}.article-head .intro{grid-area:intro;max-width:none;font-size:14px;line-height:1.5;margin:0}.article-head .meta{grid-area:meta;font-size:12px;margin:2px 0 0}.article-head>.cover{grid-area:cover;display:block;width:100%;height:auto;aspect-ratio:16/10;object-fit:cover;object-position:center;border-radius:12px;margin:10px 0 0}.prose{font-size:15.5px;line-height:1.72;overflow-wrap:anywhere}.prose h2,.recommend h2{font-family:system-ui,sans-serif;font-weight:650;letter-spacing:-.015em;margin:22px 0 7px;font-size:19px;line-height:1.4}.prose p{white-space:pre-line;margin:0 0 13px}.recommend{margin-top:24px;padding-top:12px;border-top:1px solid var(--line)}.recommend h2{margin:0 0 10px}.recommend-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.pick{display:flex;min-width:0;align-items:center;gap:10px;padding:8px;border:1px solid var(--line);border-radius:9px;background:var(--surface);font-size:13px;line-height:1.4}.pick img,.pick .no-cover{width:68px;height:76px;object-fit:cover;border-radius:6px;flex:none}.pick span{display:block;min-width:0;overflow-wrap:anywhere}.pick .meta{margin-top:3px;font-size:12px}.footer{padding:24px;border-top:1px solid var(--line);text-align:center;font-size:13px;color:var(--muted)}.footer a{margin:0 8px}.footer .footer-brand{justify-content:center;margin-bottom:10px}.footer .footer-brand svg{width:40px;height:40px}.journal-brand-line{margin:4px 0 10px;font-size:11px;color:var(--mute)}.paging{display:flex;gap:20px;margin-top:28px}.empty{padding:38px 0;color:var(--muted)}@media(max-width:1000px){.grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:750px){main{padding:14px 16px 36px}.nav{padding:8px 16px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.story-copy{padding:9px 10px}.story h2{font-size:14px}.story p{font-size:12px}.article-head .intro{font-size:13px}.article-head.has-cover{gap:6px}.article-head>.cover{aspect-ratio:4/3;border-radius:10px;margin-top:8px}.article-head h1{font-size:22px}.article-head{padding-bottom:8px;margin-bottom:8px}.prose{font-size:15px;line-height:1.68}.prose h2,.recommend h2{font-size:17px}.recommend-grid{grid-template-columns:minmax(0,1fr)}}@media(max-width:480px){main{padding-inline:10px}.hero{padding-bottom:10px;margin-bottom:12px}.hero .intro{font-size:12px}.grid{gap:8px}.story-copy{padding:8px}.story h2{font-size:13px;line-height:1.35}.story .cover{aspect-ratio:4/3;max-height:135px}.story .meta{font-size:10px}.story p{font-size:11px}}.theme-toggle{display:inline-grid;place-items:center;width:44px;height:44px;flex:none;border:0;border-radius:10px;background:var(--surface);color:var(--ink);cursor:pointer}.theme-toggle:hover{background:var(--bg)}.theme-toggle svg{width:22px;height:22px}.theme-sun,html[data-theme="dark"] .theme-moon{display:none}html[data-theme="dark"] .theme-sun{display:block}.nav nav{align-items:center}.nav nav a{display:flex;align-items:center;min-height:44px}.skip-link{position:fixed;top:8px;left:8px;z-index:100;transform:translateY(-160%);background:var(--ink);color:var(--bg);padding:10px 16px;border-radius:8px}.skip-link:focus{transform:none}@media(max-width:420px){.nav nav{gap:10px}}.hero{padding:0 0 8px;margin-bottom:10px}.hero h1{font-family:system-ui,sans-serif;font-size:22px;font-weight:700;margin:0}.grid{max-width:980px;margin:auto;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 24px}.story{border:0;border-bottom:1px solid var(--line);border-radius:0;background:transparent;padding:12px 0;position:relative}.story>a:first-child{display:grid;grid-template-columns:clamp(112px,15vw,152px) minmax(0,1fr);align-items:center;gap:12px}.story .cover{width:100%;height:auto;aspect-ratio:6/5;border-radius:7px}.story .no-cover{font-size:12px;text-align:center;padding:4px}.story-copy{padding:0}.story h2{font-size:16px;margin:3px 0;line-height:1.32}.story p{margin:2px 0;line-height:1.4;-webkit-line-clamp:1}.story .eyebrow{font-size:10px}.story .meta{font-size:11px}.listen-link{display:inline-flex!important;align-items:center;min-height:36px;margin-left:calc(clamp(112px,15vw,152px) + 12px);color:var(--accent);font-size:12px;font-weight:600}.article{max-width:760px}.narration{display:grid;grid-template-columns:44px minmax(0,1fr) repeat(3,44px);align-items:center;gap:4px 6px;padding:6px;border:1px solid var(--line);border-radius:14px;background:var(--surface);color:var(--ink);margin:8px 0 2px;min-width:0;font:12px/1.2 system-ui,sans-serif}.narration button{display:inline-flex;align-items:center;justify-content:center;min-width:44px;width:44px;height:44px;border:0;border-radius:10px;padding:0;background:transparent;color:var(--muted);cursor:pointer;position:relative}.narration button:hover{background:var(--bg);color:var(--ink)}.narration button:focus-visible,.narration input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.narration button:disabled,.narration input:disabled{opacity:.5;cursor:default}.narration button svg{width:19px;height:19px;flex:none}.narration .narration-play{background:var(--accent);color:var(--on-accent);border-radius:50%}.narration .narration-play:hover{background:var(--accent);color:var(--on-accent);opacity:.86}.narration-play[data-playing=true] .icon-play,.narration-play:not([data-playing=true]) .icon-pause{display:none}.narration button[aria-pressed=true]{color:var(--accent);background:var(--bg)}.narration button[aria-pressed=true]::after{content:"";position:absolute;bottom:3px;width:4px;height:4px;border-radius:50%;background:currentColor}.narration .narration-speed{flex-direction:column;gap:1px}.narration-speed svg{width:16px!important;height:16px!important}.narration-speed output{font:600 10px/1 system-ui;font-variant-numeric:tabular-nums}.narration-track{display:flex;align-items:center;gap:8px;min-width:0}.narration-progress{width:100%;min-width:0;flex:1;margin:0;height:24px;accent-color:var(--accent);cursor:pointer}.narration-time{font:500 11px/1.2 system-ui,sans-serif;font-variant-numeric:tabular-nums;color:var(--muted);white-space:nowrap}.narration-message{grid-column:1/-1;color:var(--muted);margin:0 5px 4px}.narration-message:empty{display:none}@media(max-width:480px){.narration{gap:2px;padding:5px;grid-template-columns:44px minmax(0,1fr) repeat(3,44px)}.narration-track{display:grid;gap:0;justify-items:end}.narration-progress{height:20px}.narration-time{font-size:10px}}.narration-cue{box-decoration-break:clone;-webkit-box-decoration-break:clone;scroll-margin-top:20vh}.narration-cue.is-reading{color:var(--ink);background:color-mix(in srgb,var(--accent) 21%,var(--bg));border-radius:3px;box-shadow:inset 0 -1px var(--accent)}html[data-theme="dark"] .narration-cue.is-reading{background:color-mix(in srgb,var(--accent) 30%,var(--bg))}@media(max-width:750px){.grid{grid-template-columns:minmax(0,1fr)}.story>a:first-child{grid-template-columns:clamp(80px,26vw,100px) minmax(0,1fr);gap:10px}.story .cover{width:100%;height:auto;aspect-ratio:1;object-fit:cover}.story h2{font-size:15px}.story p{display:none}.listen-link{margin-left:calc(clamp(80px,26vw,100px) + 10px);min-height:44px}}
.site-header .nav{max-width:none;padding:12px clamp(18px,2.4vw,48px);gap:18px}
.site-header .brand{flex:none;letter-spacing:normal}



.site-header .header-search{display:flex;align-items:center;gap:9px;width:min(52%,620px);min-height:42px;padding:0 16px;border:1px solid var(--line);border-radius:999px;background:var(--bg)}
.site-header .header-search input{flex:1;min-width:0;border:0;background:transparent;color:var(--ink);font:inherit;font-size:13px;padding:8px 0}
.site-header .header-search svg{flex:none}
.site-header nav{align-items:center;margin-left:auto}
.site-header nav a{min-height:44px}
.journal-sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.story[hidden]{display:none}
@media(max-width:620px){.site-header .nav{flex-wrap:wrap;gap:5px;padding-inline:18px}.site-header .header-search{order:3;width:100%;max-width:none;margin-top:8px}.site-header .header-search input{font-size:16px}.site-header nav{gap:12px}}

.journal-controls{display:flex;align-items:center;gap:12px;justify-content:space-between;margin-bottom:12px}
.journal-controls .fashion-categories{min-width:0;flex:1;margin:0}
.journal-filter{position:relative;flex:none}
.journal-filter summary{list-style:none;cursor:pointer;padding:10px 18px;border-radius:999px;border:1px solid var(--line);background:var(--surface)}
.journal-filter input{font:inherit;max-width:100%;background:var(--bg);color:var(--ink);border:1px solid var(--line);padding:8px}
.journal-saved{display:inline-grid;place-items:center;width:44px;height:44px;border-radius:10px;position:relative}
.journal-saved[aria-current]{color:var(--accent)}
.journal-saved[aria-current]>svg{fill:currentColor}
.journal-saved .nav-saved-count[hidden]{display:none}
.journal-saved .nav-saved-count{font-family:system-ui,sans-serif}
.story{position:relative}
.journal-save.save,.journal-save.save[aria-pressed=true]{position:absolute;right:8px;bottom:8px;border:0;color:var(--ink);background:transparent;cursor:pointer;display:grid;place-items:center;width:44px;height:44px;padding:0;border-radius:9px}
.journal-save.save>svg{width:17px;height:17px}
.journal-save.save[aria-pressed=true]{color:var(--accent)}
.journal-save.save[aria-pressed=true]>svg{fill:currentColor}
.journal-save.save:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.story .listen-link{padding-right:48px}
@media(max-width:620px){.journal-controls{flex-wrap:wrap}.journal-controls .fashion-categories{order:2;flex-basis:100%}.journal-filter{margin-left:auto}}

.site-header .nav{height:auto;min-height:60px}
.journal-controls>.header-search{display:none}
@media(max-width:620px){
 .site-header .nav{height:60px;min-height:60px;flex-wrap:nowrap}
 .journal-controls>.header-search{display:flex;align-items:center;gap:9px;flex:1;min-width:0;width:0;margin:0;order:0;min-height:44px;border:1px solid var(--line);border-radius:999px;padding:0 12px;background:var(--surface)}
 .journal-controls>.header-search input{flex:1;min-width:0;width:0;border:0;background:transparent;color:var(--ink);font:inherit;font-size:16px;padding:8px 0}
 .journal-controls>.header-search svg{flex:none}
 .journal-controls .journal-filter{order:0;margin:0}
 .journal-controls .fashion-categories{order:1}
}

@media(max-width:620px){
 .site-header .nav:has(.header-search){height:auto;flex-wrap:wrap}
 .site-header .nav>.header-search{flex-basis:100%;width:100%;max-width:100%;order:3}
}
.site-header .nav{padding-block:6px;min-height:64px;gap:12px}
.site-header .brand{letter-spacing:normal}


.site-header nav{gap:2px}
.site-header nav .theme-toggle,.site-header nav .nav-icon{width:44px;min-width:44px;height:44px;display:inline-flex;align-items:center;justify-content:center;background:transparent;border:0;border-radius:12px}
.site-header nav .theme-toggle svg{width:22px;height:22px}
.site-header nav .theme-toggle .theme-sun{display:none}
:root[data-theme=dark] .site-header nav .theme-toggle .theme-sun{display:block}
:root[data-theme=dark] .site-header nav .theme-toggle .theme-moon{display:none}
.story h2{font-weight:600;text-wrap:pretty}
.story .listen-link{min-height:44px}
.site-header .header-search,.journal-controls>.header-search{background:var(--surface);border:1px solid transparent;border-radius:14px;min-height:48px}
@media(max-width:620px){.site-header .nav{padding-inline:12px;gap:4px}.site-header nav{gap:0}.journal-controls{gap:6px}}
`;
const readyAudio=(a:Item)=>Array.isArray(a.ootd_journal_audio_jobs)?a.ootd_journal_audio_jobs.find(j=>j.state==='ready'&&Number.isInteger(j.duration_seconds)&&j.duration_seconds>0&&j.duration_seconds<=900&&Number.isSafeInteger(j.article_revision)&&j.article_revision>=0):undefined;
const audioDuration=(a:Item)=>readyAudio(a)?.duration_seconds;
const audioTime=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');

function player(a:Item){
 const audio=readyAudio(a);if(!audio)return '';const duration=audio.duration_seconds;
 const icon=(content:string,cls='')=>'<svg '+(cls?'class="'+cls+'" ':'')+'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+content+'</svg>';
 const play=icon('<path d="M8 5l12 7-12 7z" fill="currentColor" stroke="none"/>','icon-play')+icon('<path d="M9 5v14M15 5v14" stroke-width="3"/>','icon-pause');
 const speed=icon('<path d="M4.5 18a9 9 0 1 1 15 0M12 13l4-5"/><circle cx="12" cy="13" r="1"/>');
 const autoplay=icon('<path d="M20 10a8 8 0 1 0-3 8M20 5v5h-5"/><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none"/>');
 const follow=icon('<path d="M5 5h14M5 10h14M5 15h6M5 20h6M17 14v6m-3-3 3 3 3-3"/>');
 return '<section id="narasi" class="narration" aria-label="Pemutar artikel" data-duration="'+duration+'"><audio hidden preload="none" src="'+esc(journalHref(a.slug)+'/audio?revision='+audio.article_revision)+'"></audio><button type="button" class="narration-play" aria-label="Putar audio" title="Putar audio" disabled>'+play+'</button><div class="narration-track"><input class="narration-progress" type="range" min="0" max="'+duration+'" step="0.1" value="0" aria-label="Posisi audio" aria-valuetext="0:00 / '+audioTime(duration)+'" disabled><span class="narration-time" aria-hidden="true">0:00 / '+audioTime(duration)+'</span></div><button type="button" class="narration-speed" aria-label="Kecepatan audio 1 kali" title="Kecepatan audio" disabled>'+speed+'<output aria-hidden="true">1×</output></button><button type="button" class="narration-auto" aria-label="Putar otomatis" title="Putar otomatis" aria-pressed="false" disabled>'+autoplay+'</button><button type="button" class="narration-follow" aria-label="Ikuti teks" title="Ikuti teks (sorotan perkiraan)" aria-pressed="true" disabled>'+follow+'</button><small class="narration-message" role="status"></small></section>';
}
async function audioResponse(slug:string,revision:string,fetcher:typeof fetch){
 if(!journalSlugValid(slug)||! /^(0|[1-9][0-9]{0,14})$/.test(revision))return new Response(null,{status:404});
 const url=new URL(config.url+'/functions/v1/ootd-public/journal/audio');url.searchParams.set('slug',slug);url.searchParams.set('revision',revision);
 try{
  const r=await fetcher(url.href,{headers:{apikey:config.publishableKey,Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(5000)});
  if(!r.ok){await r.body?.cancel().catch(()=>{});return new Response(null,{status:r.status===404?404:503});}
  const bytes=await readBoundedBody(r,8192);if(!bytes)return new Response(null,{status:503});
  const signed=new URL(JSON.parse(new TextDecoder().decode(bytes)).url);
  if(signed.origin!==new URL(config.url).origin||signed.username||signed.password||!/^\/storage\/v1\/object\/sign\/ootd-journal-audio\/[-a-f0-9]{36}\/[-a-f0-9]{36}\.mp3$/.test(signed.pathname))return new Response(null,{status:503});
  return new Response(null,{status:302,headers:{Location:signed.href,'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
 }catch{return new Response(null,{status:503});}
}
function layout(title:string,description:string,canonical:string,body:string,opts:{status?:number;image?:string;article?:Item;noindex?:boolean}={}){
 const status=opts.status??200,index=!opts.noindex&&(status===200||status===503);
 const schema=opts.article?{'@context':'https://schema.org','@type':'Article',headline:opts.article.title,description:opts.article.excerpt,datePublished:opts.article.published_at,dateModified:opts.article.updated_at,mainEntityOfPage:canonical,author:{'@type':'Organization',name:brandSiteName,url:site},publisher:{'@type':'Organization',name:brandSiteName,url:site,logo:{'@type':'ImageObject',url:site+'/brand-logo.png'}},...(opts.image?{image:[opts.image]}:{})}:undefined;
 const html='<!doctype html><html lang="id" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><meta name="description" content="'+esc(description)+'"><meta name="robots" content="'+(index?'index,follow':'noindex,follow')+'"><link rel="canonical" href="'+esc(canonical)+'"><link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#F7F5F0"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="OOTD"><meta property="og:type" content="'+(opts.article?'article':'website')+'"><meta property="og:site_name" content="'+esc(brandSiteName)+'"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(canonical)+'">'+'<meta property="og:image" content="'+esc(opts.image||site+'/brand-social.png')+'">'+(schema?'<script type="application/ld+json">'+jsonScript(schema)+'</script>':'')+'<script src="/theme-init.js"></script><link rel="stylesheet" href="/journal-theme.css"><style>'+css+'</style><script defer src="/journal-theme.js"></script></head><body><a class="skip-link" href="#main-content">Lewati ke konten utama</a><header class="site-header site-header-home"><div class="wrap nav"><a class="brand" href="/" aria-label="'+esc(brandName)+'">'+brandMark+'</a><form class="header-search" role="search" action="/journal">'+brandIcon('search')+'<input type="search" name="q" maxlength="200" aria-label="Cari journal" placeholder="Cari journal…"></form><nav aria-label="Navigasi utama"><a class="journal-saved nav-icon" href="/journal?disimpan=1" aria-label="Artikel tersimpan (0)" title="Artikel tersimpan">'+brandIcon('heart')+'<span class="nav-saved-count" aria-hidden="true" hidden></span></a><button type="button" class="theme-toggle" aria-label="Ganti tema" aria-pressed="false" title="Mode gelap">'+brandIcon('moon',false,'theme-moon')+brandIcon('sun',false,'theme-sun')+'</button><a class="nav-icon" href="/" aria-label="Etalase" title="Etalase">'+brandIcon('home')+'</a></nav></div></header><main id="main-content">'+body+'</main><footer class="footer"><div class="footer-brand" role="img" aria-label="OOTD">'+brandSymbol+'</div><p class="journal-brand-line">'+esc(brandSiteName)+' · '+esc(brandTagline)+'</p><a href="/">Etalase</a><a href="/?halaman=tentang">Tentang Kami</a><a href="/?halaman=kebijakan-privasi">Kebijakan Privasi</a><a href="/?halaman=syarat-penggunaan">Syarat Penggunaan</a><a href="/?halaman=kontak">Kontak</a></footer></body></html>';
 return new Response(html,{status,headers:{'Content-Type':'text/html; charset=utf-8',...(!index?{'X-Robots-Tag':'noindex, follow'}:{}),...(status===503?{'Retry-After':'300'}:{})}});
}
const listParams=(params:Record<string,string>)=>({...params,status:'eq.published',published_at:'lte.'+new Date().toISOString()});
function coverMarkup(a:Item,products:Product[],lazy=true){const p=cover(a,products);return p?'<img class="cover" src="'+esc(img(p)+(lazy?'':'?size=full'))+'" alt="'+esc(p.name)+'" width="'+(lazy?'360':'1080')+'" height="'+(lazy?'360':'1080')+'" '+(lazy?'loading="lazy"':'fetchpriority="high"')+' decoding="async">':'<div class="cover no-cover" aria-hidden="true">OOTD Journal</div>';}
export async function journalResponse(request:Request,fetcher:typeof fetch=upstreamFetch){
 const u=new URL(request.url),path=u.pathname.replace(/\/$/,'')||'/';let result:Response;
 // A single canonical path; keep tracking and listening parameters intact.
 if(u.pathname!==path&&path.startsWith('/journal')&&(path==='/journal'||/^\/journal\/[a-z0-9-]+$/.test(path)||path==='/journal/sitemap.xml')){
  u.pathname=path;return new Response(null,{status:301,headers:{Location:u.href}});
 }
 const audioRoute=/^\/journal\/([^/]+)\/audio$/.exec(path);if(audioRoute)return audioResponse(audioRoute[1],u.searchParams.getAll('revision').length===1&&[...u.searchParams.keys()].length===1?u.searchParams.get('revision')!:'',fetcher);
 try{
  if(path==='/journal/sitemap.xml'){
   const urls=new Map<string,string>([[landing,'']]);for(let offset=0;offset<49000;offset+=500){const items=await rows<{slug:string;published_at?:string;updated_at?:string}>('ootd_journal_articles',listParams({select:'slug,published_at,updated_at',order:'slug.asc',limit:'500',offset:String(offset)}),fetcher);for(const item of items)if(journalSlugValid(item.slug)){const modified=Date.parse(item.updated_at??item.published_at??'');const published=Date.parse(item.published_at??'');const lastmod=Number.isFinite(modified)&&modified<=Date.now()&&(!Number.isFinite(published)||modified>=published)?new Date(modified).toISOString():'';urls.set(site+journalHref(item.slug),lastmod);}if(items.length<500)break;}
   result=new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...urls].map(([url,lastmod])=>'<url><loc>'+esc(url)+'</loc>'+(lastmod?'<lastmod>'+lastmod+'</lastmod>':'')+'</url>').join('')+'</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8'}});
  }else if(path==='/journal'){
   const raw=u.searchParams.get('page')??'1',page=/^[1-9][0-9]{0,2}$/.test(raw)&&u.searchParams.getAll('page').length<=1?Number(raw):0;
   const filtered=u.searchParams.has('q')||u.searchParams.has('disimpan');
   if(!page)result=layout('Halaman tidak ditemukan | OOTD',desc,landing,'<h1>Halaman tidak ditemukan</h1>',{status:404});
   else{
    const items=await rows<Item>('ootd_journal_articles',listParams({select:columns,order:'published_at.desc,id.asc',limit:String(pageSize+1),offset:String((page-1)*pageSize)}),fetcher);
    const visible=items.slice(0,pageSize).filter(a=>journalSlugValid(a.slug)),products=await related(visible,fetcher);
    const cards=visible.map(a=>'<article class="story" data-slug="'+esc(a.slug)+'" data-topic="'+esc(a.topic)+'" data-date="'+esc(a.published_at??'')+'"><a href="'+esc(journalHref(a.slug))+'">'+coverMarkup(a,products)+'<div class="story-copy"><span class="eyebrow">'+esc(a.topic)+'</span><h2>'+esc(a.title)+'</h2><p>'+esc(a.excerpt)+'</p><span class="meta">'+esc(date(a.published_at))+'</span></div></a>'+(audioDuration(a)?'<a class="listen-link" href="'+esc(journalHref(a.slug)+'?dengarkan=1#narasi')+'">▷ Dengarkan · '+audioTime(audioDuration(a)!)+'</a>':'')+'<button class="journal-save save" type="button" data-save="'+esc(a.slug)+'" aria-label="Simpan artikel '+esc(a.title)+'" aria-pressed="false">'+brandIcon('heart')+'</button></article>').join('');
    const body='<h1 class="journal-sr-only">Journal</h1><div class="journal-controls"><div class="fashion-categories" aria-label="Topik artikel"><button type="button" class="chip" data-topic-filter="" aria-pressed="true">Semua</button>'+['Inspirasi','Panduan','Padu padan','Perbandingan','Musiman'].map(topic=>'<button type="button" class="chip" data-topic-filter="'+esc(topic)+'" aria-pressed="false">'+esc(topic)+'</button>').join('')+'</div><details class="catalog-filter journal-filter"><summary>Filter <span aria-hidden="true">⌄</span></summary><div class="catalog-popover"><label>Urutan<select id="journal-sort"><option value="baru">Terbaru</option><option value="lama">Terlama</option></select></label><label>Tanggal<input id="journal-date" type="date"></label><button type="button" class="text-link journal-reset">Hapus filter</button></div></details></div><p class="journal-search-status" role="status"></p>'+(cards?'<section class="grid" aria-label="Artikel terbaru">'+cards+'</section>':'<p class="empty">Belum ada artikel terbit. Temukan koleksi fashion pilihan di <a href="/">etalase OOTD</a>.</p>')+'<nav class="paging" aria-label="Halaman artikel">'+(page>1?'<a href="/journal'+(page>2?'?page='+(page-1):'')+'">← Sebelumnya</a>':'')+(items.length>pageSize?'<a href="/journal?page='+(page+1)+'">Berikutnya →</a>':'')+'</nav>';
    result=layout('OOTD Journal | Outfit Of The Deen',desc,landing+(page>1?'?page='+page:''),body,{status:page>1&&!visible.length?404:200,noindex:!visible.length||filtered});
   }
  }else{
   const slug=path.slice('/journal/'.length);const items=journalSlugValid(slug)?await rows<Item>('ootd_journal_articles',listParams({select:columns+',body',slug:'eq.'+slug,limit:'1'}),fetcher):[];
   const a=items[0];if(!a||!a.body)result=layout('Artikel tidak ditemukan | OOTD',desc,landing,'<a class="back" href="/journal">← Journal</a><h1>Artikel tidak ditemukan</h1>',{status:404});
   else{
    const recent=await rows<Item>('ootd_journal_articles',listParams({select:columns,order:'published_at.desc,id.asc',limit:'19',offset:'0'}),fetcher).catch(()=>[]);
    const products=await related([a,...recent.slice(0,18)],fetcher),p=cover(a,products),image=p?img(p)+'?size=full':undefined;
    const productCategories=new Map(products.filter(p=>typeof p.category_id==='string'&&uuid(p.category_id)).map(p=>[p.id,p.category_id!]));
    const recommendations=relatedJournal(a,recent,Date.now(),productCategories);
    const picks=[...new Set(a.product_ids)].map(id=>products.find(p=>p.id===id)).filter((p):p is Product=>!!p).slice(0,5).sort((a,b)=>Number(b.status==='active')-Number(a.status==='active'));
    const body='<article class="article" data-journal-slug="'+esc(a.slug)+'" data-metrics-endpoint="'+esc(config.url+'/functions/v1/ootd-public/metrics/journal')+'" data-metrics-key="'+esc(config.publishableKey)+'"><a class="back" href="/journal">← Semua artikel</a><header class="article-head'+(image?' has-cover':'')+'"><p class="eyebrow">'+esc(a.topic)+'</p><h1>'+(readyAudio(a)?'<span data-narration-title>'+esc(a.title)+'</span>':esc(a.title))+'</h1><p class="intro">'+esc(a.excerpt)+'</p><p class="meta">Redaksi OOTD · '+esc(date(a.published_at))+' · '+journalMinutes(a.body)+' menit baca</p>'+player(a)+(image?coverMarkup(a,products,false):'')+'</header><div class="prose">'+journalBlocks(a.body).map(b=>'<'+b.type+(readyAudio(a)?' data-narration-block':'')+'>'+esc(b.text)+'</'+b.type+'>').join('')+'</div>'+(picks.length?'<section class="recommend" aria-label="Shop the Journal"><h2>Pilihan produk OOTD</h2><div class="recommend-grid">'+picks.map(p=>'<a class="pick" data-product-slug="'+esc(p.slug)+'" href="'+esc(productUrl(p.slug))+'">'+(img(p)?'<img src="'+esc(img(p))+'" alt="'+esc(p.name)+'" width="98" height="110" loading="lazy">':'<span class="no-cover">OOTD</span>')+'<span><b>'+esc(p.name)+'</b><span class="meta">'+(p.status==='soldout'?'Stok habis':Number.isSafeInteger(p.price)&&p.price>0?esc(price(p.price)):'Harga belum tersedia')+'</span><span class="meta">Lihat detail →</span></span></a>').join('')+'</div></section>':'')+(recommendations.length?'<section class="recommend" aria-label="Bacaan terkait"><h2>Bacaan terkait</h2><div class="recommend-grid">'+recommendations.map(r=>'<a class="pick" href="'+esc(journalHref(r.slug))+'"><span><b>'+esc(r.title)+'</b><span class="meta">'+esc(r.topic)+' · '+esc(date(r.published_at))+'</span></span></a>').join('')+'</div></section>':'')+'</article>';
    result=layout(a.title+' | OOTD Journal',a.excerpt,site+journalHref(a.slug),body,{image,article:a});
   }
  }
 }catch{const canonical=path==='/journal'?landing:site+path;result=path==='/journal/sitemap.xml'?new Response('Sitemap sementara tidak tersedia',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Retry-After':'300'}}):layout('Journal sementara tidak tersedia | OOTD',desc,canonical,'<h1>Journal sementara tidak tersedia</h1><p>Coba kembali beberapa saat lagi.</p>',{status:503});}
 return request.method==='HEAD'?new Response(null,{status:result.status,headers:result.headers}):result;
}
