import {createSign} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {site,maxPages,audience,canonicalPage,validReport,type PageCheck,type Issue,type SeoReport,type GoogleRow,type Inspection} from '../supabase/functions/ootd-seo-monitor/policy.ts';
const endpoint='https://iwpnvfoyjxhgaiegnaza.supabase.co/functions/v1/ootd-seo-monitor';
const timeout=()=>AbortSignal.timeout(15000);
const decode=(s:string)=>s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>');
export function sitemapUrls(xml:string){
 if(!/<urlset(?:\s|>)/.test(xml)||!/<\/urlset>/.test(xml))throw Error('invalid_sitemap');
 const urls=[...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(m=>decode(m[1]));
 return [...new Set(urls)].filter(canonicalPage);
}
function attr(tag:string,name:string){return new RegExp('(?:^|\\s)'+name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i').exec(tag)?.slice(1).find(v=>v!==undefined)??'';}
export function inspectHtml(url:string,status:number,headers:Headers,html:string):PageCheck{
 const issues:Issue[]=[];
 if(status>=300&&status<400)issues.push('redirect');
 else if(status!==200)issues.push('http_error');
 if(status!==200)return {url,status,issues};
 const head=html.match(/<head\b[^>]*>[\s\S]*?<\/head>/i)?.[0]??'';
 const canonical=[...head.matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]).filter(t=>attr(t,'rel').toLowerCase()==='canonical');
 if(!canonical.length)issues.push('canonical_missing');
 else if(canonical.length!==1||decode(attr(canonical[0],'href'))!==url)issues.push('canonical_mismatch');
 const metas=[...head.matchAll(/<meta\b[^>]*>/gi)].map(m=>m[0]);
 if(/\bnoindex\b/i.test(headers.get('x-robots-tag')??'')||metas.some(t=>['robots','googlebot'].includes(attr(t,'name').toLowerCase())&&/\bnoindex\b/i.test(attr(t,'content'))))issues.push('noindex');
 if(!head.match(/<title[^>]*>\s*[^<\s][^<]*<\/title>/i))issues.push('title_missing');
 const desc=decode(attr(metas.find(t=>attr(t,'name').toLowerCase()==='description')??'','content')).trim();
 if(!desc)issues.push('description_missing');else if(desc.length<50)issues.push('description_short');
 if(!/<h1\b[^>]*>[\s\S]*?\S[\s\S]*?<\/h1>/i.test(html))issues.push('h1_missing');
 if(url.includes('?produk=')&&!/"@type"\s*:\s*"Product"/.test(html))issues.push('product_schema_missing');
 if(new URL(url).pathname.startsWith('/journal/')&&!/"@type"\s*:\s*"Article"/.test(html))issues.push('article_schema_missing');
 return {url,status,issues};
}
async function boundedText(r:Response,max=2*1024*1024){if(!r.body)throw Error('empty');const reader=r.body.getReader();let size=0;const chunks:Uint8Array[]=[];try{for(;;){const p=await reader.read();if(p.done)break;size+=p.value.length;if(size>max){await reader.cancel();throw Error('limit');}chunks.push(p.value);}}finally{reader.releaseLock();}return Buffer.concat(chunks).toString('utf8');}
async function page(url:string):Promise<PageCheck>{
 try{const r=await fetch(url,{redirect:'manual',signal:timeout()});if(r.status!==200){await r.body?.cancel();return inspectHtml(url,r.status,r.headers,'');}return inspectHtml(url,r.status,r.headers,await boundedText(r));}catch{return {url,status:null,issues:['network_error']};}
}
async function parallel<T,R>(values:T[],run:(v:T)=>Promise<R>,limit=4){const out:R[]=[];let i=0;await Promise.all(Array.from({length:Math.min(limit,values.length)},async()=>{for(;;){const j=i++;if(j>=values.length)return;out[j]=await run(values[j]);}}));return out;}
const date=(offset:number)=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
const base64=(s:string)=>Buffer.from(s).toString('base64url');
const readonlyScope='https://www.googleapis.com/auth/webmasters.readonly';
export async function refreshSearchToken(secret:string, request:typeof fetch=fetch):Promise<string>{
 const {client_id,client_secret,refresh_token}=JSON.parse(secret);
 if(typeof client_id!=='string'||!client_id.endsWith('.apps.googleusercontent.com')||
    typeof client_secret!=='string'||!client_secret||typeof refresh_token!=='string'||!refresh_token)
   throw Error('google_config');
 const response=await request('https://oauth2.googleapis.com/token',{
   method:'POST',redirect:'error',signal:timeout(),
   body:new URLSearchParams({client_id,client_secret,refresh_token,grant_type:'refresh_token'})
 });
 if(!response.ok)throw Error('google_auth');
 const token=await response.json();
 if(token.scope!==readonlyScope||token.token_type!=='Bearer'||typeof token.access_token!=='string'||!token.access_token)
   throw Error('google_scope');
 return token.access_token;
}
async function googleToken(secret:string){
 const sa=JSON.parse(secret);if(typeof sa.client_email!=='string'||typeof sa.private_key!=='string')throw Error('google_config');
 const now=Math.floor(Date.now()/1000),unsigned=base64(JSON.stringify({alg:'RS256',typ:'JWT'}))+'.'+base64(JSON.stringify({iss:sa.client_email,scope:'https://www.googleapis.com/auth/webmasters.readonly',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600}));
 const sign=createSign('RSA-SHA256');sign.update(unsigned);const assertion=unsigned+'.'+sign.sign(sa.private_key,'base64url');
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),redirect:'error',signal:timeout()});
 if(!r.ok)throw Error('google_auth');const t=await r.json();if(typeof t.access_token!=='string')throw Error('google_auth');return t.access_token as string;
}
async function googleReport(urls:string[]):Promise<SeoReport['google']>{
 const start=date(-32),end=date(-3),g:SeoReport['google']={state:'not_connected',start,end,totals:null,queries:[],daily:[],inspection:[]};
 const oauth=process.env.GSC_OAUTH_JSON;
 const secret=oauth||process.env.GSC_SERVICE_ACCOUNT_JSON;if(!secret)return g;
 g.state='unavailable';
 try{
  const token=oauth?await refreshSearchToken(oauth):await googleToken(secret);const property=process.env.GSC_PROPERTY||site+'/';if(![site+'/','sc-domain:ootd.web.id'].includes(property))throw Error('property');
  const post=async(url:string,body:unknown)=>{const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:timeout()});if(!r.ok){await r.body?.cancel();throw Error('google_http_'+r.status);}return await r.json();};
  const analytics='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(property)+'/searchAnalytics/query';
  const query=(dimensions:string[],rowLimit:number)=>post(analytics,{startDate:start,endDate:end,type:'web',dataState:'final',dimensions,rowLimit});
  const metric=(r:any)=>({clicks:r.clicks,impressions:r.impressions,ctr:r.ctr,position:r.position});
  const totals=await query([],1);g.totals=totals.rows?.length?metric(totals.rows[0]):{clicks:0,impressions:0,ctr:0,position:0};
  g.state='partial';
  const results=await Promise.allSettled([query(['query'],30),query(['date'],30)]);
  const rows=(x:PromiseSettledResult<any>):GoogleRow[]=>x.status==='fulfilled'?(x.value.rows??[]).filter((r:any)=>typeof r.keys?.[0]==='string'&&r.keys[0].length<=300&&!/[\u0000-\u001f\u007f]/.test(r.keys[0])).map((r:any)=>({key:r.keys[0],...metric(r)})):[];
  g.queries=rows(results[0]);g.daily=rows(results[1]);
  let failed=false;
  // Keep sitemap order and stop queuing on quota or authorization failures.
  const deadline=Date.now()+300000;
  let stopped=false;
  const inspections=await parallel(urls,async(url):Promise<Inspection|null>=>{
   for(let attempt=0;attempt<2;attempt++){
    if(stopped||Date.now()>deadline)return null;
    try{
     const x=await post('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',{inspectionUrl:url,siteUrl:property,languageCode:'id-ID'});
     const i=x.inspectionResult?.indexStatusResult;
     if(!i)return null;
     return {url,verdict:String(i.verdict??'VERDICT_UNSPECIFIED').slice(0,50),coverage:String(i.coverageState??'').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,250)};
    }catch(error){
     if(error instanceof Error&&/^google_http_4/.test(error.message)){stopped=true;return null;}
     if(!attempt)await new Promise(resolve=>setTimeout(resolve,1000));
    }
   }
   return null;
  },4);
  g.inspection=inspections.filter((item):item is Inspection=>item!==null);
  failed=g.inspection.length!==urls.length;
  if(!failed&&results.every(x=>x.status==='fulfilled'))g.state='ready';
 }catch{/* Optional source remains explicitly unavailable, technical crawl still completes. */}
 return g;
}
export async function run(){
 const checked_at=new Date().toISOString(),all=new Set<string>();
 const sitemaps=await Promise.all(['/sitemap.xml','/journal/sitemap.xml'].map(async path=>{const url=site+path;try{const r=await fetch(url,{redirect:'manual',signal:timeout()});if(!r.ok)throw Error('sitemap_http');const urls=sitemapUrls(await boundedText(r));urls.forEach(u=>all.add(u));return {url,ok:true,count:urls.length};}catch{return {url,ok:false,count:0};}}));
 const sorted=[...all].sort(),offset=sorted.length>maxPages?Math.floor(Date.now()/86400000)*maxPages%sorted.length:0;
 const urls=[...sorted.slice(offset),...sorted.slice(0,offset)].slice(0,maxPages),pages=await parallel(urls,page),google=await googleReport(urls);
 const report:SeoReport={version:1,checked_at,sitemaps,discovered:all.size,pages,google};
 if(!validReport(report))throw Error('invalid_report');
 const u=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL??'');u.searchParams.set('audience',audience);
 const oidc=await fetch(u,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:timeout()});if(!oidc.ok)throw Error('oidc');
 const token=(await oidc.json()).value;if(typeof token!=='string')throw Error('oidc');
 const body=JSON.stringify(report);
 const saved=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body))},body,signal:AbortSignal.timeout(30000),redirect:'error'});
 if(!saved.ok)throw Error('report_http_'+saved.status);
 const receipt=await saved.json();if(receipt.recorded!==true)throw Error('receipt');
 console.log('SEO report recorded: '+pages.length+' / '+all.size+' URLs; issues '+pages.filter(p=>p.issues.length).length+'; Google '+google.state+'; retention '+Boolean(receipt.retention_ok));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)run().catch(()=>{console.error('SEO monitor could not record report');process.exitCode=1;});
