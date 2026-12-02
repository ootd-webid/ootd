import {sameMarketplaceURL,safeTitle} from './product-seo.ts';
import {cleanDescription} from './clean-description.ts';
export type MarketReview={stars:number;text:string};
export type MarketData={price:number|null;sizes:string[];colors:string[];reviews:MarketReview[];description:string|null;title?:string};
export const emptyMarketData=():MarketData=>({price:null,sizes:[],colors:[],reviews:[],description:null});
function plain(value:unknown,max:number){if(typeof value!=='string')return '';const s=value.replace(/\s+/g,' ').trim();return s.length<=max&&!/[<>\u0000-\u001f\u007f]/.test(s)&&!/(https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:\+?62|08)\d{8,13}\b)/i.test(s)?s:'';}
function list(value:unknown){if(!Array.isArray(value))return [];return [...new Set(value.map(x=>plain(x,48)).filter(Boolean))].slice(0,20).filter((_,i,all)=>all.slice(0,i+1).join(', ').length<=500);}
export function marketData(value:unknown,verified:boolean):MarketData{
 if(!verified||!value||typeof value!=='object')return emptyMarketData();
 const v=value as Record<string,unknown>;
 const price=typeof v.price==='number'&&Number.isInteger(v.price)&&v.price>0&&v.price<=2147483647&&v.price_currency==='IDR'&&v.price_kind==='single_visible_price'?v.price:null;
 const reviews:MarketReview[]=[];const seen=new Set<string>();
 if(Array.isArray(v.reviews))for(const raw of v.reviews){
  if(!raw||typeof raw!=='object'||!Number.isInteger(raw.stars)||raw.stars<1||raw.stars>5||raw.visible!==true)continue;
  const text=plain(raw.summary,200),key=text.toLowerCase();if(text.length<12||seen.has(key))continue;
  seen.add(key);reviews.push({stars:raw.stars,text:'Ringkasan AI: '+text});if(reviews.length===5)break;
 }
 const title=typeof v.title==='string'&&typeof v.title_evidence==='string'&&v.title.trim()===v.title_evidence.trim()?safeTitle(v.title,''):'';
 return {...(title?{title}:{}),price,sizes:list(v.sizes),colors:list(v.colors),reviews:reviews.slice(0,3),description:typeof v.description==='string'?plain(cleanDescription(v.description),1600)||null:null};
}
export const marketPrompt=' Jika URL benar-benar menunjukkan produk yang sama, ekstrak hanya fakta yang terlihat jelas: title adalah judul produk persis dari heading halaman, title_evidence harus salinan heading yang sama; bila tidak terlihat gunakan null. price berupa integer IDR harga jual saat ini yang tunggal dan tidak bersyarat, price_currency IDR, price_kind single_visible_price. Jika rentang harga, varian berbeda, voucher, harga coret, mata uang lain, atau tidak pasti, price=null dan price_kind=unknown. sizes dan colors array string dari pilihan produk yang terlihat, bukan dugaan. reviews berisi maksimal 5 objek {stars:angka 1-5, summary:ringkasan bahasa Indonesia pendek dari satu ulasan nyata yang terlihat, visible:true}; pilih sampai 3 ulasan aktual yang paling informatif, utamakan terbaru bila tanggal terlihat, pertahankan makna dan bintang asli, termasuk kritik, jangan memilih hanya ulasan positif, jangan mengarang bintang atau ulasan, jangan menyalin nama pembeli, kontak, atau kutipan panjang. Jika ulasan tidak terlihat atau bintangnya tidak jelas, reviews=[]. Setiap ulasan juga wajib memiliki source_url URL produk yang sama dan evidence berupa kutipan pendek 8–180 karakter dari ulasan yang benar-benar terbaca, tanpa identitas pembeli. Jika bukti atau sumber tidak tersedia, jangan sertakan ulasan itu. description adalah deskripsi SEO natural berdasarkan fakta produk yang terkonfirmasi, tanpa klaim promosi/keyword spam. Jangan mengarang. Keluarkan field market_data:{title,title_evidence,price,price_currency,price_kind,sizes,colors,reviews,description}. Bila data tidak tersedia gunakan null atau [].';

export function evidencedMarketData(value:unknown,link:string){
 if(!value||typeof value!=='object')return value;
 const data=value as Record<string,unknown>;
 return {...data,reviews:Array.isArray(data.reviews)?data.reviews.filter((r:any)=>r?.visible===true&&typeof r.source_url==='string'&&sameMarketplaceURL(link,r.source_url)&&typeof r.evidence==='string'&&r.evidence.trim().length>=8&&r.evidence.length<=180):[]};
}
