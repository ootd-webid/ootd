import {brandDescription,brandSeoTitle,brandTagline,brandSymbol,brandSiteName} from '../lib/brand-mark';
import {catalogImageSizes} from '../lib/catalog-image-sizes';
import {cardTitle,shelfTitle} from '../lib/storefront-labels';
import type {Product} from '../lib/catalog-types';
import {parseStorefrontSettings} from '../lib/storefront-config';
import {site,validSlug,htmlEscape as esc,productUrl,photoUrl,photoAlt,productDescription,productDetailParagraphs,jsonScript} from '../lib/seo-content';
export type SeoCatalog={categories:{id:string;name:string;slug:string}[];products:Omit<Product,'popularity'>[];settings:{key:string;value:unknown}[];received:number};
const brand=brandSiteName;
const logo=site+'/brand-logo.png';
const socialImage=site+'/brand-social.png';
const price=(n:number)=>'Rp'+n.toLocaleString('id-ID');
const organization={'@type':'Organization','@id':site+'/#organization',name:brand,alternateName:'OOTD',url:site+'/',logo,slogan:brandTagline,description:brandDescription};
const website={'@type':'WebSite','@id':site+'/#website',url:site+'/',name:brand,alternateName:['OOTD','ootd.web.id'],inLanguage:'id',publisher:{'@id':organization['@id']}};
export function brandIdentitySchema(){return jsonScript({'@context':'https://schema.org','@graph':[organization,website]});}
function images(p:SeoCatalog['products'][number]){return [...p.product_images].sort((a,b)=>a.position-b.position).map((item,index)=>({url:photoUrl(item.id),alt:photoAlt(p,item.alt,index)})).filter(x=>x.url);}
function photo(p:SeoCatalog['products'][number],priority=false,card=false,eager=priority){const image=images(p)[0];if(!image)return '';
 const url=esc(card?image.url:image.url+'?size=full');
 const responsive=card?' srcset="'+url+' 360w, '+url+'?size=full 1080w" sizes="'+(eager?'':'auto, ')+catalogImageSizes()+'"':'';
 return '<div class="catalog-image-frame"><img class="product-photo" src="'+url+'"'+responsive+' alt="'+esc(image.alt)+'" width="'+(card?360:1080)+'" height="'+(card?360:1080)+'" decoding="async" loading="'+(eager?'eager':'lazy')+'"'+(priority?' fetchpriority="high"':'')+'></div>';}
function link(p:SeoCatalog['products'][number]){return '<a href="'+esc(productUrl(p.slug))+'">'+esc(cardTitle(p.name))+'</a>';}
export function renderSeoCatalog(data:SeoCatalog,slug:string|null,categorySlug:string|null=null){
 const selectedCategory=categorySlug?data.categories.find(c=>c.slug===categorySlug):null;
 const products=data.products.filter(p=>(!categorySlug||p.category_id===selectedCategory?.id)&&validSlug(p.slug)&&['active','soldout'].includes(p.status)&&data.categories.some(c=>c.id===p.category_id));
 const settings=parseStorefrontSettings(data.settings);
 const p=slug?products.find(p=>p.slug===slug):undefined;
 const graph:Record<string,unknown>[]=[organization,website];
 const shell=(body:string)=>'<main id="main-content"'+(slug?' class="wrap inner-page"':'')+' data-ootd-prerender="true">'+body+'</main>';
 const back='<a class="back" href="/">← Etalase OOTD</a>';
 const footer='<footer class="site-footer"><div class="wrap footer-inner"><div class="footer-brand" role="img" aria-label="OOTD">'+brandSymbol+'</div><nav class="chips" aria-label="Informasi"><a href="/journal">Journal</a><a href="/?halaman=tentang" aria-label="Tentang Kami"><span class="footer-label-full">Tentang Kami</span><span class="footer-label-short" aria-hidden="true">Tentang</span></a><a href="/?halaman=kebijakan-privasi" aria-label="Kebijakan Privasi"><span class="footer-label-full">Kebijakan Privasi</span><span class="footer-label-short" aria-hidden="true">Privasi</span></a><a href="/?halaman=syarat-penggunaan" aria-label="Syarat Penggunaan"><span class="footer-label-full">Syarat Penggunaan</span><span class="footer-label-short" aria-hidden="true">Syarat</span></a><a href="/?halaman=kontak">Kontak</a></nav><span class="footer-contact"><small>'+esc(brandSiteName)+' · '+esc(brandTagline)+'</small><small>© '+new Date().getFullYear()+' ootd.web.id</small></span></div></footer>';
 if(categorySlug&&!selectedCategory)return {status:404,title:'Kategori tidak ditemukan | OOTD',description:'Kategori tidak tersedia di katalog OOTD.',image:logo,body:shell(back+'<h1>Kategori tidak ditemukan</h1>')+footer,schema:'',seed:null,index:false};
 if(slug&&!p)return {status:404,title:'Produk tidak ditemukan | OOTD',description:'Produk tidak tersedia di katalog OOTD.',image:logo,body:shell(back+'<h1>Produk tidak ditemukan</h1>')+footer,schema:'',seed:null};
 if(p){
  const category=data.categories.find(c=>c.id===p.category_id);
  const photos=images(p);
  const desc=productDescription(p),paragraphs=productDetailParagraphs(p.name,p.note);
  const node:Record<string,unknown>={'@type':'Product','@id':productUrl(p.slug)+'#product',name:p.name,url:productUrl(p.slug),description:paragraphs.join('\n\n')||p.name,image:photos.map(i=>i.url)};
  if(Number.isFinite(p.price)&&p.price>0)node.offers={'@type':'Offer',price:p.price,priceCurrency:'IDR',...(p.status==='soldout'?{availability:'https://schema.org/OutOfStock'}:{})};
  if(category)node.category=category.name;
  // Selected marketplace excerpts are not an aggregate rating. Never claim OOTD is the seller or that stock is verified live.
  const canonical=productUrl(p.slug);
  const breadcrumbs={'@id':canonical+'#breadcrumb'};
  graph.push({'@type':'ItemPage','@id':canonical+'#webpage',url:canonical,name:p.name,inLanguage:'id',isPartOf:{'@id':website['@id']},mainEntity:{'@id':node['@id']},breadcrumb:breadcrumbs},node,{'@type':'BreadcrumbList',...breadcrumbs,itemListElement:[{'@type':'ListItem',position:1,name:'OOTD',item:site+'/'},{'@type':'ListItem',position:2,name:p.name,item:productUrl(p.slug)}]});
  const market=({shopee:'Shopee',tokopedia:'Tokopedia',tiktok_shop:'TikTok Shop'} as Record<string,string>)[p.marketplace]||'marketplace';
  const body=shell(back+'<article class="details-grid product-details"><div class="detail-gallery">'+photo(p,true)+'</div><div class="detail-copy"><h1>'+esc(p.name)+'</h1><p class="price">'+esc(price(p.price))+'</p>'+ (p.status==='soldout'?'<p>Stok habis</p>':'')+'<div class="product-description">'+paragraphs.map(text=>'<p>'+esc(text)+'</p>').join('')+'</div>'+ (p.sizes.length?'<p>Ukuran · '+esc(p.sizes.join(', '))+'</p>':'')+(p.colors.length?'<p>Warna · '+esc(p.colors.join(', '))+'</p>':'')+'<p>Transaksi berlangsung di '+esc(market)+'. Harga dapat berubah.</p>'+(category?'<p><a href="/?kategori='+encodeURIComponent(category.slug)+'">Lihat '+esc(category.name)+' lainnya</a></p>':'')+'</div></article>')+footer;
  return {status:200,title:p.name+' | OOTD',description:desc,image:photos[0]?.url||logo,body,schema:jsonScript({'@context':'https://schema.org','@graph':graph}),seed:{...data,products:[p]}};
 }
 const categories=data.categories.filter(c=>validSlug(c.slug));
 const cards=products.map((item,i)=>'<article><div class="card-media"><a class="card-photo-link" aria-label="'+esc(cardTitle(item.name))+'" href="'+esc(productUrl(item.slug))+'">'+photo(item,i===0,true,i<3)+'</a></div><div class="fashion-card-copy"><h3 class="catalog-product-name">'+link(item)+'</h3><b>'+esc(price(item.price))+'</b>'+(item.status==='soldout'?'<span class="stock">Stok habis</span>':'')+'</div></article>').join('');
 const heading=selectedCategory?'Rekomendasi '+selectedCategory.name:shelfTitle(settings.title);
 const desc=selectedCategory?'Jelajahi rekomendasi '+selectedCategory.name+' di OOTD. Bandingkan foto, detail dan harga produk dari marketplace.':brandDescription;
 if(selectedCategory&&products.length)graph.push({'@type':'CollectionPage',name:heading,url:site+'/?kategori='+encodeURIComponent(selectedCategory.slug),mainEntity:{'@type':'ItemList',itemListElement:products.map((item,i)=>({'@type':'ListItem',position:i+1,url:productUrl(item.slug)}))}});
 const headingHtml=selectedCategory?'<div class="category-heading"><h1>'+esc(heading)+'</h1></div>':'<div class="shelf-heading visually-hidden"><h1>'+esc(heading)+'</h1></div>';
 const body=shell('<section class="wrap catalog catalog-editorial" data-tablet-columns="2">'+headingHtml+'<nav aria-label="Kategori fashion">'+categories.map(c=>'<a class="chip" href="/?kategori='+encodeURIComponent(c.slug)+'">'+esc(c.name)+'</a>').join(' ')+'</nav><h2>Etalase fashion</h2><div class="product-grid">'+cards+'</div>'+(!products.length?'<p>Belum ada produk pada kategori ini.</p>':'')+'</section>')+footer;
 return {status:200,title:selectedCategory?heading+' | OOTD':brandSeoTitle,description:desc.slice(0,160),image:products.length&&selectedCategory?images(products[0])[0]?.url||socialImage:socialImage,body,schema:jsonScript({'@context':'https://schema.org','@graph':graph}),seed:{...data,products},index:!selectedCategory||products.length>0};
}
