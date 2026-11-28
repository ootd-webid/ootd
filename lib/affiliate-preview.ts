import { Parser } from 'htmlparser2';
import robotsParser from 'robots-parser';
import { affiliateMarketplace } from './product-input';

async function boundedText(response:Response) {
  const reader=response.body?.getReader();
  if (!reader) return '';
  const decoder=new TextDecoder();
  let text='',bytes=0;
  try {
    while(bytes<192*1024) {
      const chunk=await reader.read();
      if(chunk.done) break;
      const count=Math.min(chunk.value.length,192*1024-bytes);
      text+=decoder.decode(chunk.value.subarray(0,count),{stream:true});
      bytes+=count;
    }
    return text+decoder.decode();
  } finally {await reader.cancel();}
}
export function readOpenGraph(html:string,base:string) {
  let title='',image='';
  const parser=new Parser({onopentag(tag,attrs) {
    if(tag!=='meta') return;
    if(attrs.property==='og:title') title ||= (attrs.content??'').trim().slice(0,200);
    if(attrs.property==='og:image' && attrs.content) {
      try {
        const url=new URL(attrs.content,base);
        if(url.protocol==='https:' && !url.username && !url.password) image ||= url.href;
      } catch { /* Ignore malformed metadata. */ }
    }
  }});
  parser.end(html);
  return {title,image};
}
export async function lookupAffiliate(value:string) {
  const marketplace=affiliateMarketplace(value);
  if(!marketplace || value.length>4096) return null;
  const opts:RequestInit={redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(6000),headers:{'User-Agent':'OOTDPreview/1.0'}};
  let url=new URL(value);
  for(let hop=0;hop<4;hop++) {
    if(affiliateMarketplace(url.href)!==marketplace) return null;
    const robotsUrl=new URL('/robots.txt',url);
    const rules=await fetch(robotsUrl,opts);
    if(rules.ok) {
      const body=await boundedText(rules);
      if(body.length>=192*1024 || robotsParser(robotsUrl.href,body).isAllowed(url.href,'OOTDPreview')===false) return null;
    } else {
      await rules.body?.cancel();
      if(rules.status!==404) return null;
    }
    const response=await fetch(url,opts);
    if(response.status>=300 && response.status<400) {
      await response.body?.cancel();
      const next=response.headers.get('location');
      if(!next) return null;
      url=new URL(next,url);continue;
    }
    if(!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
      await response.body?.cancel();return null;
    }
    const data=readOpenGraph(await boundedText(response),url.href);
    return data.title || data.image ? {...data,marketplace} : null;
  }
  return null;
}
