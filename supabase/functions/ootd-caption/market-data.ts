import {safeTitle} from './product-seo.ts';
import {cleanDescription} from './clean-description.ts';
export type MarketData={price:number|null;sizes:string[];colors:string[];description:string|null;title?:string};
export const emptyMarketData=():MarketData=>({price:null,sizes:[],colors:[],description:null});
function plain(value:unknown,max:number){if(typeof value!=='string')return '';const s=value.replace(/\s+/g,' ').trim();return s.length<=max&&!/[<>\u0000-\u001f\u007f]/.test(s)&&!/(https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:\+?62|08)\d{8,13}\b)/i.test(s)?s:'';}
function list(value:unknown){if(!Array.isArray(value))return [];return [...new Set(value.map(x=>plain(x,48)).filter(Boolean))].slice(0,20).filter((_,i,all)=>all.slice(0,i+1).join(', ').length<=500);}
export function marketData(value:unknown,verified:boolean):MarketData{
 if(!verified||!value||typeof value!=='object')return emptyMarketData();
 const v=value as Record<string,unknown>;
 const price=typeof v.price==='number'&&Number.isInteger(v.price)&&v.price>0&&v.price<=2147483647&&v.price_currency==='IDR'&&v.price_kind==='single_visible_price'?v.price:null;
 const title=typeof v.title==='string'&&typeof v.title_evidence==='string'&&v.title.trim()===v.title_evidence.trim()?safeTitle(v.title,''):'';
 return {...(title?{title}:{}),price,sizes:list(v.sizes),colors:list(v.colors),description:typeof v.description==='string'?plain(cleanDescription(v.description),1600)||null:null};
}
export const marketPrompt=' Ekstrak hanya fakta produk yang benar-benar terlihat pada halaman yang sama. title adalah judul persis pada heading produk, title_evidence salinan heading yang sama. price berupa integer IDR harga tunggal tidak bersyarat, price_currency IDR, price_kind single_visible_price. Rentang harga, voucher, harga coret, atau harga tidak pasti: price=null. sizes dan colors hanya pilihan yang terlihat. description adalah deskripsi SEO singkat berdasarkan fakta terkonfirmasi, bukan klaim promosi. Jangan mengambil, merangkum, atau mengembalikan ulasan, rating, komentar atau identitas pembeli. Jangan mengarang data. Keluarkan market_data:{title,title_evidence,price,price_currency,price_kind,sizes,colors,description}. Data tidak terlihat harus null atau [].';
