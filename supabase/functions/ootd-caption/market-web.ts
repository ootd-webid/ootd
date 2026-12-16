import {affiliateMarketplace} from './product-seo.ts';
// Canonical identity is for research only; never rewrite the saved affiliate URL.
export function canonicalShopeeURL(link:string):string|null{
 if(affiliateMarketplace(link)!=='shopee')return null;
 const u=new URL(link);if(u.hostname!=='shopee.co.id')return null;
 const match=/^\/(?:product|opaanlp)\/(\d+)\/(\d+)\/?$/.exec(u.pathname)||/-i\.(\d+)\.(\d+)\/?$/.exec(u.pathname);
 return match?'https://shopee.co.id/product/'+match[1]+'/'+match[2]:null;
}
export async function resolveShopeeProduct(link:string,fetcher:typeof fetch):Promise<string>{
 if(affiliateMarketplace(link)!=='shopee'||!['s.shopee.co.id','shope.ee'].includes(new URL(link).hostname))return link;
 const signal=AbortSignal.timeout(4000);
 let current=link;
 try{
  for(let i=0;i<4;i++){
   const r=await fetcher(current,{method:'HEAD',redirect:'manual',credentials:'omit',signal});
   const location=r.headers.get('location');
   if(![301,302,303,307,308].includes(r.status)||!location)return link;
   const next=new URL(location,current);
   if(affiliateMarketplace(next.href)!=='shopee')return link;
   if(canonicalShopeeURL(next.href))return next.href;
   if(!['s.shopee.co.id','shope.ee'].includes(next.hostname))return link;
   current=next.href;
  }
 }catch{/* Unable to prove redirect identity; retain exact original. */}
 return link;
}

// Description research has a bounded GET fallback for affiliate redirects that
// do not support HEAD. Never follow a redirect outside the allowlisted Shopee
// hosts and never read marketplace response bodies or send cookies.
export async function resolveShopeeDescriptionLink(link:string,fetcher:typeof fetch){
 const head=await resolveShopeeProduct(link,fetcher);
 if(canonicalShopeeURL(head))return canonicalShopeeURL(head)!;
 if(head!==link||affiliateMarketplace(link)!=='shopee'||!['s.shopee.co.id','shope.ee'].includes(new URL(link).hostname))return head;
 const signal=AbortSignal.timeout(4000);let current=link;
 try{
  for(let i=0;i<4;i++){
   const r=await fetcher(current,{method:'GET',redirect:'manual',credentials:'omit',signal});
   const location=r.headers.get('location');await r.body?.cancel().catch(()=>{});
   if(![301,302,303,307,308].includes(r.status)||!location)return link;
   const next=new URL(location,current);
   if(affiliateMarketplace(next.href)!=='shopee')return link;
   if(canonicalShopeeURL(next.href))return canonicalShopeeURL(next.href)!;
   if(!['s.shopee.co.id','shope.ee'].includes(next.hostname))return link;
   current=next.href;
  }
 }catch{/* Do not infer product identity. */}
 return link;
}
