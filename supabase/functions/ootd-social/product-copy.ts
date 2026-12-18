// A to-one embed is an object at runtime, but an untyped Supabase client can infer an array.
type ProductRef={slug:string|null};
export function linkedSlug(products:ProductRef|ProductRef[]|null|undefined){
 const product=Array.isArray(products)?(products.length===1?products[0]:null):products;
 return typeof product?.slug==='string'?product.slug:null;
}

// Render at read/send time so drafts stay editable and never store stale catalog URLs.
export function productCopy(channel:'facebook'|'threads',raw:string,buy:string,slug?:string|null){
 const facebook=channel==='facebook';
 const tags=new Set<string>();
 const body=raw.replace(/https?:\/\/\S+|www\.\S+|#[\p{L}\p{N}_]+/giu,part=>{
  if(facebook&&part.startsWith('#')&&!/afiliasi|affiliate|komisi/i.test(part))tags.add(part);
  return '';
 }).replace(/^[ \t]*(?:Beli di sini|Lihat pilihan lainnya di OOTD)[ \t]*:[ \t]*$/gim,'')
 .replace(/[ \t]+$/gm,'').replace(/\n{3,}/g,'\n\n').trim();
 const links:string[]=[];
 if(/^https:\/\/\S+$/i.test(buy))links.push('Beli di sini: '+buy);
 if(slug&&/^[\w-]+$/.test(slug))links.push('Lihat pilihan lainnya di OOTD: https://ootd.web.id/?produk='+slug);
 if(tags.size)links.push([...tags].join(' '));
 const footer=links.length?'\n\n'+links.join('\n\n'):'';
 const room=(facebook?5000:500)-footer.length;
 if(room<1)throw Error('product_links_too_long');
 const intro=body.length<=room?body:body.slice(0,room-1).replace(/[\uD800-\uDBFF]$/,'').replace(/\s+\S*$/,'').trimEnd()+'…';
 return intro+footer;
}
