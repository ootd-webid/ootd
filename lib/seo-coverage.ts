import {canonicalPage,type SeoReport} from '../supabase/functions/ootd-seo-monitor/policy';
const kinds=['product','category','journal','other'] as const;
export type CoverageKind=typeof kinds[number];
export function coverageByKind(report:SeoReport){
 const rows=kinds.map(kind=>({kind,checked:0,technicalIssues:0,indexed:0,review:0,unknown:0}));
 const inspections=new Map<string,string>();
 for(const item of report.google.inspection){
  if(inspections.has(item.url)&&inspections.get(item.url)!==item.verdict)inspections.set(item.url,'VERDICT_UNSPECIFIED');
  else inspections.set(item.url,item.verdict);
 }
 const seen=new Set<string>();
 for(const page of report.pages){
  if(!canonicalPage(page.url)||seen.has(page.url))continue;
  seen.add(page.url);const u=new URL(page.url);
  const kind=u.searchParams.has('produk')?'product':u.searchParams.has('kategori')?'category':u.pathname.startsWith('/journal')?'journal':'other';
  const row=rows.find(r=>r.kind===kind)!;row.checked++;if(page.issues.length)row.technicalIssues++;
  const verdict=inspections.get(page.url);
  if(verdict==='PASS')row.indexed++;else if(verdict==='FAIL'||verdict==='NEUTRAL')row.review++;else row.unknown++;
 }
 return rows;
}
