export const journalTopics=['Inspirasi','Panduan','Padu padan','Perbandingan','Musiman'] as const;
export type JournalStatus='draft'|'published'|'archived';
export type JournalArticle={id:string;slug:string;title:string;excerpt:string;body:string;topic:string;product_ids:string[];status:JournalStatus;published_at:string|null;updated_at:string;revision:number;narration_revision?:number};
export const journalSlugValid=(s:string)=>s.length<=160&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
export function journalSlug(title:string){return title.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,160).replace(/^-|-$/g,'');}
export function journalBlocks(body:string){
 const blocks:{type:'h2'|'p';text:string}[]=[];let paragraph:string[]=[];
 const flush=()=>{if(paragraph.length)blocks.push({type:'p',text:paragraph.join('\n')});paragraph=[];};
 for(const raw of body.replace(/\r\n?/g,'\n').split('\n')){const line=raw.trim();if(!line){flush();continue;}if(/^##\s+/.test(line)){flush();blocks.push({type:'h2',text:line.replace(/^##\s+/,'')});}else paragraph.push(line);}
 flush();return blocks;
}
export function journalMinutes(body:string){return Math.max(1,Math.ceil(body.trim().split(/\s+/).filter(Boolean).length/200));}
export function journalHref(slug?:string){return '/journal'+(slug?'/'+encodeURIComponent(slug):'');}
export function journalValidation(a:Pick<JournalArticle,'title'|'slug'|'excerpt'|'body'|'topic'|'product_ids'>,publish=false){
 if(a.title.trim().length<3||a.title.length>160||!journalSlugValid(a.slug)||a.excerpt.length>320||a.body.length>30000||!journalTopics.some(t=>t===a.topic)||a.product_ids.length>5||new Set(a.product_ids).size!==a.product_ids.length)return 'Periksa judul, slug, kategori, panjang tulisan dan pilihan produk.';
 if(publish&&(a.excerpt.trim().length<20||a.body.trim().length<200))return 'Lengkapi ringkasan minimal 20 karakter dan isi minimal 200 karakter sebelum terbit.';
 return '';
}

export type JournalReference=Pick<JournalArticle,'slug'|'title'|'topic'|'product_ids'|'published_at'>;
export function relatedJournal<T extends JournalReference>(current:JournalReference,items:T[],now=Date.now(),productCategories:ReadonlyMap<string,string>=new Map()):T[]{
 const seen=new Set<string>();const ids=new Set(current.product_ids);
 const categories=new Set([...ids].map(id=>productCategories.get(id)).filter((v):v is string=>!!v));
 return items.flatMap(a=>{
  const date=Date.parse(a.published_at??'');
  if(a.slug===current.slug||seen.has(a.slug)||!journalSlugValid(a.slug)||!Number.isFinite(date)||date>now||!Array.isArray(a.product_ids))return [];
  const overlap=new Set(a.product_ids.filter(id=>ids.has(id))).size;
  const sharedCategories=new Set(a.product_ids.map(id=>productCategories.get(id)).filter((v):v is string=>!!v&&categories.has(v))).size;
  const score=overlap*100+Number(a.topic===current.topic)*10+Math.min(sharedCategories,5);
  if(!score)return [];
  seen.add(a.slug);return [{a,score,date}];
 }).sort((x,y)=>y.score-x.score||y.date-x.date||x.a.slug.localeCompare(y.a.slug)).slice(0,3).map(r=>r.a);
}
