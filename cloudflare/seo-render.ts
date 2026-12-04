import type {Product} from '../lib/catalog-types';
import {rankRelated} from '../lib/recommendations';
import {parseStorefrontSettings} from '../lib/storefront-config';
import {site,validSlug,htmlEscape as esc,productUrl,photoUrl,photoAlt,productDescription,jsonScript} from '../lib/seo-content';
export type SeoCatalog={categories:{id:string;name:string;slug:string}[];products:Omit<Product,'popularity'>[];settings:{key:string;value:unknown}[];received:number};
const brand='OOTD';
const logo=site+'/favicon-48.png';
const price=(n:number)=>'Rp'+n.toLocaleString('id-ID');
const organization={'@type':'Organization','@id':site+'/#organization',name:brand,url:site+'/',logo};
const website={'@type':'WebSite','@id':site+'/#website',url:site+'/',name:brand,inLanguage:'id',publisher:{'@id':organization['@id']}};
function images(p:SeoCatalog['products'][number]){return [...p.product_images].sort((a,b)=>a.position-b.position).map((item,index)=>({url:photoUrl(item.id),alt:photoAlt(p,item.alt,index)})).filter(x=>x.url);}
function photo(p:SeoCatalog['products'][number],priority=false){const image=images(p)[0];return image?'<div class="catalog-image-frame"><img class="product-photo" src="'+esc(image.url)+'" alt="'+esc(image.alt)+'" width="360" height="480" decoding="async" loading="'+(priority?'eager':'lazy')+'"'+(priority?' fetchpriority="high"':'')+'></div>':'';}
function link(p:SeoCatalog['products'][number]){return '<a href="'+esc(productUrl(p.slug))+'">'+esc(p.name)+'</a>';}
export function renderSeoCatalog(data:SeoCatalog,slug:string|null,categorySlug:string|null=null,related:SeoCatalog['products']=[]){
 const selectedCategory=categorySlug?data.categories.find(c=>c.slug===categorySlug):null;
 const products=data.products.filter(p=>(!categorySlug||p.category_id===selectedCategory?.id)&&validSlug(p.slug)&&['active','soldout'].includes(p.status)&&data.categories.some(c=>c.id===p.category_id));
 const settings=parseStorefrontSettings(data.settings);
 const p=slug?products.find(p=>p.slug===slug):undefined;
 const graph:Record<string,unknown>[]=[organization,website];
 const shell=(body:string)=>'<main id="main-content" class="wrap" data-ootd-prerender="true">'+body+'</main>';
 const back='<a class="back" href="/">← Etalase OOTD</a>';
 const footer='<footer class="wrap"><a href="/?halaman=tentang">Tentang Kami</a> · <a href="/?halaman=kebijakan-privasi">Kebijakan Privasi</a> · <a href="/?halaman=syarat-penggunaan">Syarat Penggunaan</a> · <a href="/?halaman=kontak">Kontak</a></footer>';
 if(categorySlug&&!selectedCategory)return {status:404,title:'Kategori tidak ditemukan | OOTD',description:'Kategori tidak tersedia di katalog OOTD.',image:logo,body:shell(back+'<h1>Kategori tidak ditemukan</h1>')+footer,schema:'',seed:null,index:false};
 if(slug&&!p)return {status:404,title:'Produk tidak ditemukan | OOTD',description:'Produk tidak tersedia di katalog OOTD.',image:logo,body:shell(back+'<h1>Produk tidak ditemukan</h1>')+footer,schema:'',seed:null};
 if(p){
  const category=data.categories.find(c=>c.id===p.category_id);
  const photos=images(p);
  const desc=productDescription(p);
  const node:Record<string,unknown>={'@type':'Product','@id':productUrl(p.slug)+'#product',name:p.name,url:productUrl(p.slug),description:p.note||p.name,image:photos.map(i=>i.url)};
  if(Number.isFinite(p.price)&&p.price>0)node.offers={'@type':'Offer',price:p.price,priceCurrency:'IDR',url:productUrl(p.slug),...(p.status==='soldout'?{availability:'https://schema.org/OutOfStock'}:{})};
  if(category)node.category=category.name;
  // Selected marketplace excerpts are not an aggregate rating. Never claim OOTD is the seller or that stock is verified live.
  graph.push(node,{'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'OOTD',item:site+'/'},{'@type':'ListItem',position:2,name:p.name,item:productUrl(p.slug)}]});
  const market=({shopee:'Shopee',tokopedia:'Tokopedia',tiktok_shop:'TikTok Shop'} as Record<string,string>)[p.marketplace]||'marketplace';
  const relatedItems=rankRelated(p,related.filter(x=>data.categories.some(c=>c.id===x.category_id)));
  const relatedHtml=relatedItems.length?'<section class="related-products"><h2>Produk terkait</h2><ul>'+relatedItems.map(x=>'<li>'+link(x)+' · '+esc(price(x.price))+'</li>').join('')+'</ul></section>':'';
  const body=shell(back+'<article class="details-grid product-details"><div class="detail-gallery">'+photo(p,true)+'</div><div class="detail-copy"><h1>'+esc(p.name)+'</h1><p class="price">'+esc(price(p.price))+'</p>'+ (p.status==='soldout'?'<p>Stok habis</p>':'')+'<p>Harga bisa berubah di marketplace.</p><p>'+esc(p.note||'')+'</p>'+ (p.sizes.length?'<p>Ukuran · '+esc(p.sizes.join(', '))+'</p>':'')+(p.colors.length?'<p>Warna · '+esc(p.colors.join(', '))+'</p>':'')+'<p>Informasi produk dari '+esc(market)+' · Tautan afiliasi</p>'+(category?'<p><a href="/?kategori='+encodeURIComponent(category.slug)+'">Lihat '+esc(category.name)+' lainnya</a></p>':'')+'</div></article>'+relatedHtml)+footer;
  return {status:200,title:p.name+' | OOTD',description:desc,image:photos[0]?.url||logo,body,schema:jsonScript({'@context':'https://schema.org','@graph':graph}),seed:{...data,products:[p]}};
 }
 const categories=data.categories.filter(c=>validSlug(c.slug));
 const cards=products.map((item,i)=>'<article><div class="card-media"><a class="card-photo-link" href="'+esc(productUrl(item.slug))+'">'+photo(item,i<2)+'</a></div><div class="fashion-card-copy"><h3 class="catalog-product-name">'+link(item)+'</h3><b>'+esc(price(item.price))+'</b>'+(item.status==='soldout'?'<span class="stock">Stok habis</span>':'')+'</div></article>').join('');
 const heading=selectedCategory?'Rekomendasi '+selectedCategory.name:settings.title;
 const desc=selectedCategory?'Jelajahi rekomendasi '+selectedCategory.name+' di OOTD. Bandingkan foto, detail dan harga produk dari marketplace.':settings.description;
 if(selectedCategory&&products.length)graph.push({'@type':'CollectionPage',name:heading,url:site+'/?kategori='+encodeURIComponent(selectedCategory.slug),mainEntity:{'@type':'ItemList',itemListElement:products.map((item,i)=>({'@type':'ListItem',position:i+1,url:productUrl(item.slug)}))}});
 const body=shell('<section class="catalog catalog-editorial"><div class="fashion-hero"><div class="hero-copy"><h1>'+esc(heading)+'</h1><p>'+esc(desc)+'</p></div></div><nav aria-label="Kategori fashion">'+categories.map(c=>'<a class="chip" href="/?kategori='+encodeURIComponent(c.slug)+'">'+esc(c.name)+'</a>').join(' ')+'</nav><h2>Etalase fashion</h2><div class="product-grid">'+cards+'</div>'+(!products.length?'<p>Belum ada produk pada kategori ini.</p>':'')+'</section>')+footer;
 return {status:200,title:selectedCategory?heading+' | OOTD':'Rekomendasi Fashion Wanita, Pria & Busana Muslim | OOTD',description:desc.slice(0,160),image:products.length&&selectedCategory?images(products[0])[0]?.url||logo:logo,body,schema:jsonScript({'@context':'https://schema.org','@graph':graph}),seed:{...data,products},index:!selectedCategory||products.length>0};
}
