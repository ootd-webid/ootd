import {mergeVariants} from '../lib/research-tools';
import {useEffect,useState} from 'react';
import {inspectMarket,type MarketData,type ResearchFact} from './auto-category';
import {ResearchEvidence} from './product-research-panel';
import {requireAdmin} from './auth';
import {requireVersion} from '../lib/product-write';
import {cleanDescription} from '../supabase/functions/ootd-caption/clean-description';
type Product={id:string;name:string;price:number;marketplace:string;affiliate_url:string;note:string;sizes:string[];colors:string[];updated_at?:string};
export function MarketReview({product,initial,done}:{product:Product;initial?:MarketData;done:(updates:Record<string,unknown>)=>void}){
 const [data,setData]=useState<MarketData|undefined>(initial),[busy,setBusy]=useState(false),[error,setError]=useState(''),[unavailable,setUnavailable]=useState(false);
 const [facts,setFacts]=useState<ResearchFact[]>([]);
 const [fields,setFields]=useState<string[]>([]);const [ready,setReady]=useState(false),[checkedAt,setCheckedAt]=useState<string>();
 function choose(d:MarketData){setFacts(d.facts??[]);setData(d);setFields([]);}
 async function check(force=false){if(busy)return;setBusy(true);setError('');setUnavailable(false);setData(undefined);setFields([]);setFacts([]);setCheckedAt(undefined);try{const r=await inspectMarket(product.id,force);if(r.link_status==='retrieved'){choose(r.market_data);setFacts(r.facts??[]);setCheckedAt(r.checked_at);}else{setData(undefined);setUnavailable(true);}}catch(e){setError(e instanceof Error?e.message:'Pemeriksaan gagal.');}finally{setBusy(false);}}
 useEffect(()=>{if(initial)choose(initial);else void check();setReady(true);},[]);
 async function apply(){if(!data||busy||!fields.length)return;setBusy(true);setError('');try{
 const v:Record<string,unknown>={};
 if(fields.includes('title')&&data.title)v.name=data.title;
 if(fields.includes('price')&&data.price!==null){v.price=data.price;v.price_checked_at=new Date().toISOString();}
 if(fields.includes('sizes')&&data.sizes.length)v.sizes=mergeVariants(product.sizes,data.sizes);
 if(fields.includes('colors')&&data.colors.length)v.colors=mergeVariants(product.colors,data.colors);
 if(fields.includes('description')&&data.description)v.note=cleanDescription(data.description);
 if([v.sizes,v.colors].some(items=>Array.isArray(items)&&items.join(', ').length>500))throw Error('Varian melebihi 500 karakter. Tinjau di editor produk terlebih dahulu.');
 if(!Object.keys(v).length)return;
 const sb=await requireAdmin();const q=sb.from('products').update(v).eq('id',product.id).eq('affiliate_url',product.affiliate_url).is('deleted_at',null).eq('updated_at',requireVersion(product.updated_at));
 const r=await q.select('updated_at').single();if(r.error)throw Error('Produk berubah atau gagal disimpan. Tutup dan periksa kembali.');done({...v,updated_at:r.data.updated_at});
 }catch(e){setError(e instanceof Error?e.message:'Gagal menyimpan.');}finally{setBusy(false);}}
 const rupiah=(n:number)=>'Rp'+n.toLocaleString('id-ID');
 const row=(id:string,label:string,detail:string)=> <label className="market-review-row"><input type="checkbox" checked={fields.includes(id)} disabled={busy} onChange={e=>setFields(old=>e.target.checked?[...old,id]:old.filter(x=>x!==id))}/><span><strong>{label}</strong><small>{detail}</small></span></label>;
 return <section className="market-review"><a href={product.affiliate_url} target="_blank" rel="noopener noreferrer sponsored">Buka sumber marketplace ↗</a>
 {busy&&<p role="status">Memeriksa atau menyimpan data marketplace…</p>}{error&&<p role="alert">{error}</p>}
 {unavailable&&<p role="status">URL atau data produk tidak terverifikasi. Data lama dipertahankan.</p>}
 {data&&<>{checkedAt&&<p className="muted">Rekomendasi otomatis · {new Date(checkedAt).toLocaleString('id-ID')}</p>}<p className="muted">Bandingkan rekomendasi dengan sumber sebelum menerapkan. Harga dan varian dapat berubah.</p><ResearchEvidence facts={facts}/>{data.title&&row('title','Judul produk',product.name+' → '+data.title)}{data.price!==null?row('price','Harga '+rupiah(data.price),rupiah(product.price)+' → '+rupiah(data.price)):<p>Harga tunggal tidak terbaca atau tidak pasti.</p>}{data.sizes.length?row('sizes','Ukuran setelah digabung',mergeVariants(product.sizes,data.sizes).join(', ')):<p>Ukuran belum terbaca.</p>}{data.colors.length?row('colors','Warna setelah digabung',mergeVariants(product.colors,data.colors).join(', ')):<p>Warna belum terbaca.</p>}{data.description&&row('description','Deskripsi SEO',data.description)}
 <button className="btn" disabled={busy||!fields.length} onClick={()=>void apply()}>Terapkan pilihan</button></>}
 {ready&&<button className="btn alt" disabled={busy} onClick={()=>void check(true)}>Periksa ulang data</button>}</section>;
}
