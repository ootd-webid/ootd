export const site='https://ootd.web.id';
export const maxPages=120;
export const audience='ootd-seo-monitor-v1';
export const trustedSeoWorkflow=(p:Record<string,unknown>)=>{
 const workflow='ootd-webid/ootd/.github/workflows/seo-monitor.yml@refs/heads/main';
 return p.repository_id==='1474764182'&&p.repository==='ootd-webid/ootd'&&p.ref==='refs/heads/main'&&p.workflow_ref===workflow&&(p.job_workflow_ref===undefined||p.job_workflow_ref===workflow)&&['schedule','workflow_dispatch','push'].includes(String(p.event_name));
};
export function canonicalPage(value:unknown):value is string{
 if(typeof value!=='string'||value.length>350)return false;
 try{const u=new URL(value);if(u.origin!==site||u.username||u.password||u.hash||u.href!==value)return false;
  const slug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  if(u.pathname==='/journal')return !u.search;
  if(/^\/journal\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(u.pathname))return !u.search;
  if(u.pathname!=='/')return false;
  if(!u.search)return true;
  const entries=[...u.searchParams];if(entries.length!==1)return false;
  const [k,v]=entries[0];return k==='halaman'?['tentang','kebijakan-privasi','syarat-penggunaan','kontak'].includes(v):['produk','kategori'].includes(k)&&slug.test(v)&&v!=='tersimpan';
 }catch{return false;}
}
export const issues=['http_error','redirect','canonical_missing','canonical_mismatch','noindex','title_missing','description_missing','description_short','h1_missing','product_schema_missing','article_schema_missing','network_error'] as const;
export type Issue=typeof issues[number];
export type PageCheck={url:string;status:number|null;issues:Issue[]};
export type GoogleRow={key:string;clicks:number;impressions:number;ctr:number;position:number};
export type Inspection={url:string;verdict:string;coverage:string};
export type SeoReport={version:1;checked_at:string;sitemaps:{url:string;ok:boolean;count:number}[];discovered:number;pages:PageCheck[];google:{state:'not_connected'|'unavailable'|'partial'|'ready';start:string;end:string;totals:Omit<GoogleRow,'key'>|null;queries:GoogleRow[];daily:GoogleRow[];inspection:Inspection[]}};
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const count=(v:unknown,max:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=max;
const short=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const day=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'));
const metric=(v:unknown)=>rec(v)&&count(v.clicks,1e12)&&count(v.impressions,1e12)&&typeof v.ctr==='number'&&Number.isFinite(v.ctr)&&v.ctr>=0&&v.ctr<=1&&typeof v.position==='number'&&Number.isFinite(v.position)&&v.position>=0&&v.position<=1e6;
export function validReport(v:unknown,now=Date.now()):v is SeoReport{
 if(!rec(v)||v.version!==1||typeof v.checked_at!=='string'||!Number.isFinite(Date.parse(v.checked_at))||Math.abs(now-Date.parse(v.checked_at))>86400000||!count(v.discovered,100000))return false;
 if(!Array.isArray(v.sitemaps)||v.sitemaps.length!==2||v.sitemaps.some((s,i)=>!rec(s)||s.url!==site+['/sitemap.xml','/journal/sitemap.xml'][i]||typeof s.ok!=='boolean'||!count(s.count,50000)))return false;
 if(!Array.isArray(v.pages)||v.pages.length>maxPages||v.pages.length>Number(v.discovered)||!v.pages.every(p=>rec(p)&&canonicalPage(p.url)&&(p.status===null||(count(p.status,599)&&Number(p.status)>=100))&&Array.isArray(p.issues)&&p.issues.length<=issues.length&&p.issues.every(i=>issues.includes(i)))||new Set(v.pages.map(p=>p.url)).size!==v.pages.length)return false;
 const pages=v.pages;
 const g=v.google;
 if(!rec(g)||!['not_connected','unavailable','partial','ready'].includes(String(g.state))||!day(g.start)||!day(g.end)||String(g.start)>String(g.end)||!(g.totals===null||metric(g.totals)))return false;
 for(const [rows,max] of [[g.queries,30],[g.daily,30]] as const){if(!Array.isArray(rows)||rows.length>max||!rows.every(r=>rec(r)&&short(r.key,300)&&metric(r)))return false;}
 if(!Array.isArray(g.inspection)||g.inspection.length>maxPages||!g.inspection.every(i=>rec(i)&&canonicalPage(i.url)&&short(i.verdict,50)&&short(i.coverage,250)&&pages.some(p=>p.url===i.url)))return false;
 return true;
}
