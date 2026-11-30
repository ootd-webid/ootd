import {prepareVideo} from './video';
import {useEffect,useState} from 'react';
import {z} from 'zod';
import {requireAdmin} from './auth';
import {stalePriceDate,type ProductShortcut} from './overview';
import {Gallery} from './gallery';
import {AffiliateContent} from './affiliate-content';
import {productInput,affiliateMarketplace} from '../lib/product-input';
import {PRODUCT_PAGE_SIZE} from '../lib/admin-ui';
type Category={id:string;name:string};
type Review={source:string;stars:number;text:string};
type Product={reviews?:Review[];video_path?:string|null;id:string;name:string;affiliate_url:string;marketplace:string;category_id:string;price:number;note:string;sizes:string[];colors:string[];status:string;price_checked_at:string|null;deleted_at:string|null};
const statuses:Record<string,string>={draft:'Draf',active:'Tayang',hidden:'Tersembunyi',soldout:'Habis'};
const format=(n:number)=>'Rp'+n.toLocaleString('id-ID');
export function Products({shortcut={}}:{shortcut?:ProductShortcut}){
 const params=new URLSearchParams(location.search);
 const [share,setShare]=useState<Product|null>(null);
 const [reviewFilter,setReviewFilter]=useState(shortcut.mode==='photo'||shortcut.mode==='price'?shortcut.mode:'');
 const [rows,setRows]=useState<Product[]>([]),[categories,setCategories]=useState<Category[]>([]),[count,setCount]=useState(0),[page,setPage]=useState(1),[query,setQuery]=useState(params.get('cari')??''),[search,setSearch]=useState(params.get('cari')??''),[status,setStatus]=useState(params.get('status')??''),[category,setCategory]=useState(params.get('kategori')??''),[sort,setSort]=useState(params.get('urut')??'baru'),[edit,setEdit]=useState<Product|'new'|null>(shortcut.mode==='new'?'new':null),[pending,setPending]=useState(true),[msg,setMsg]=useState(''),[success,setSuccess]=useState(''),[revision,reload]=useState(0);
 useEffect(()=>{
  const url=new URL(location.href);
  for(const [key,value] of Object.entries({cari:search,status,kategori:category,urut:sort==='baru'?'':sort})){
   if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);
  }
  if(!reviewFilter&&['photo','price'].includes(url.searchParams.get('tinjau')??''))url.searchParams.delete('tinjau');
  history.replaceState(null,'',url);
 },[search,status,category,sort,reviewFilter]);
 useEffect(()=>{
  if(!shortcut.id)return;
  let alive=true;
  void (async()=>{const client=await requireAdmin();const result=await client.from('products').select('*').eq('id',shortcut.id).is('deleted_at',null).single();
   if(result.error)throw Error('Produk tidak tersedia.');if(alive)setEdit(result.data);
  })().catch(()=>{if(alive)setMsg('Produk tidak tersedia.');});
  return()=>{alive=false;};
 },[shortcut.id]);
 useEffect(()=>{let alive=true;setPending(true);setRows([]);setCount(0);setMsg('');
 (async()=>{const sb=await requireAdmin();let q=sb.from('products').select('id,name,affiliate_url,marketplace,category_id,price,note,sizes,colors,status,price_checked_at,deleted_at,reviews,video_path,product_images()',{count:'exact'});
 q=status==='sampah'?q.gte('deleted_at',new Date(Date.now()-30*86400000).toISOString()):q.is('deleted_at',null);
 if(reviewFilter==='photo')q=q.is('product_images',null);
 if(reviewFilter==='price')q=q.eq('status','active').or('price_checked_at.is.null,price_checked_at.lt.'+stalePriceDate());
 if(status&&status!=='sampah')q=q.eq('status',status);
 if(category)q=q.eq('category_id',category);
 if(search)q=q.ilike('name','%'+search.replace(/[\\%_]/g,'\\$&')+'%');
 const [p,c]=await Promise.all([q.order(sort==='baru'?'created_at':sort.startsWith('harga')?'price':'name',{ascending:!['baru','harga-tinggi'].includes(sort)}).order('id').range((page-1)*PRODUCT_PAGE_SIZE,page*PRODUCT_PAGE_SIZE-1),sb.from('categories').select('id,name').order('position').order('id')]);
 if(p.error||c.error)throw Error('Daftar produk atau kategori gagal dimuat.');
 if(alive){setRows(p.data);setCategories(c.data);setCount(p.count??0);}
 })().catch(()=>{if(alive)setMsg('Daftar produk gagal dimuat. Periksa sesi dan koneksi.');}).finally(()=>{if(alive)setPending(false);});return()=>{alive=false;};
 },[page,search,status,category,sort,revision,reviewFilter]);
 async function save(f:FormData){
  if(pending||!edit)return;setPending(true);setMsg('');setSuccess('');
  try{
   const p=productInput.safeParse(Object.fromEntries(f));if(!p.success)throw Error('Periksa nama, harga, kategori, status dan tautan sesuai marketplace.');
   const sb=await requireAdmin();const old=edit==='new'?null:edit;
   const reviews=z.array(z.object({source:z.enum(['shopee','tokopedia','tiktok_shop']),stars:z.number().int().min(1).max(5),text:z.string().trim().min(1).max(1500)})).max(30).parse(JSON.parse(String(f.get('reviews')??'[]')));
   const values={...p.data,reviews,...(!old||old.price!==p.data.price?{price_checked_at:new Date().toISOString()}:{})};
   const slug=(p.data.name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'produk')+'-'+crypto.randomUUID().slice(0,8);
   const r=old?await sb.from('products').update(values).eq('id',old.id).is('deleted_at',null).select('id').single():await sb.from('products').insert({...values,slug}).select('id').single();
   if(r.error)throw Error('Produk gagal disimpan. Periksa kategori dan coba lagi.');
   setEdit({...old,...values,id:r.data!.id,price_checked_at:values.price_checked_at??old?.price_checked_at??null,deleted_at:null});
   setSuccess('Produk disimpan.');
  }catch(e){setMsg(e instanceof Error?e.message:'Gagal menyimpan produk.');}finally{setPending(false);}
 }
 async function change(p:Product,action:'trash'|'restore'|'check'|'active'|'hidden'){
  if(pending||!z.uuid().safeParse(p.id).success)return;
  if(action==='trash'&&!confirm('Pindahkan '+p.name+' ke sampah? Produk dapat dipulihkan selama 30 hari.'))return;
  setPending(true);setMsg('');setSuccess('');
  try{const sb=await requireAdmin();const now=new Date();const v=action==='trash'?{deleted_at:now.toISOString()}:action==='restore'?{deleted_at:null,status:'hidden'}:action==='check'?{price_checked_at:now.toISOString()}:{status:action};
   const q=sb.from('products').update(v).eq('id',p.id);
   const r=await (action==='restore'?q.gte('deleted_at',new Date(now.getTime()-30*86400000).toISOString()):q.is('deleted_at',null)).select('id').single();
   if(r.error)throw Error('Produk tidak dapat diperbarui. Muat ulang.');
   setSuccess('Produk diperbarui.');setPage(1);reload(n=>n+1);
  }catch(e){setMsg(e instanceof Error?e.message:'Gagal memperbarui produk.');}finally{setPending(false);}
 }
 if(share)return <section className="share-workspace"><div className="section-head"><h2>Caption &amp; link</h2><button type="button" className="btn alt" onClick={()=>setShare(null)}>Kembali ke produk</button></div><p className="share-product-name">{share.name}</p><AffiliateContent key={share.id} product={share.id} affiliateUrl={share.affiliate_url}/><Gallery id={share.id} downloadOnly/></section>;
 return <>
 {msg&&<p role="alert">{msg}</p>}{success&&<p role="status">{success}</p>}
 {edit?<section className="product-workspace"><div className="section-head"><h2>{edit==='new'?'Tambah produk':'Edit produk'}</h2><div className="chips">{(edit==='new'||edit.status==='draft')&&<button className="btn alt" form="studio-product" name="draft" disabled={pending}>Simpan draf</button>}{(edit==='new'||edit.status==='draft')&&<button className="btn" form="studio-product" name="publish" disabled={pending}>Tayangkan</button>}{edit!=='new'&&edit.status!=='draft'&&<button className="btn admin-primary" form="studio-product" disabled={pending}>Simpan perubahan</button>}{edit!=='new'&&<button type="button" className="btn alt" onClick={()=>{setShare(edit);window.scrollTo(0,0);}}>Caption &amp; link</button>}<a className="btn alt jump-preview" href="#buyer-preview">Lihat pratinjau</a><button className="btn alt" disabled={pending} onClick={()=>{setEdit(null);const url=new URL(location.href);url.searchParams.delete('produk');if(url.searchParams.get('tinjau')==='new')url.searchParams.delete('tinjau');history.replaceState(null,'',url);setMsg('');reload(n=>n+1);}}>Kembali</button></div></div><Editor key={edit==='new'?'new':edit.id} product={edit==='new'?undefined:edit} categories={categories} pending={pending} save={save}/></section>:<>
 <div className="section-head"><span>{count} produk</span><button className="btn" disabled={pending||!categories.length} onClick={()=>{setEdit('new');setMsg('');setSuccess('');}}>Tambah produk</button></div>
 {!pending&&!categories.length&&<p>Tambahkan kategori terlebih dahulu.</p>}
 <form className="category-form panel admin-filters" onSubmit={e=>{e.preventDefault();setSearch(query.trim().slice(0,200));setPage(1);}}>
 {reviewFilter&&<p>{reviewFilter==='photo'?'Produk tanpa foto':'Harga perlu diperiksa'}</p>}<label>Cari produk<input value={query} maxLength={200} onChange={e=>setQuery(e.target.value)}/></label>
 <label>Kategori<select value={category} onChange={e=>{setCategory(e.target.value);setPage(1);}}><option value="">Semua kategori</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <label>Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">Semua status</option>{Object.entries(statuses).map(([v,l])=><option key={v} value={v}>{l}</option>)}<option value="sampah">Sampah (30 hari)</option></select></label>
 <label>Urutkan<select value={sort} onChange={e=>{setSort(e.target.value);setPage(1);}}><option value="baru">Terbaru</option><option value="nama">Nama</option><option value="harga">Harga terendah</option><option value="harga-tinggi">Harga tertinggi</option></select></label>
 <button className="btn alt" disabled={pending}>Cari</button><button type="button" className="btn alt" onClick={()=>{setQuery('');setSearch('');setStatus('');setCategory('');setSort('baru');setReviewFilter('');setPage(1);}}>Hapus filter</button></form>
 {pending?<p role="status">Memuat produk…</p>:rows.length?<div className="catalog-scroll product-list"><table><thead><tr><th>Produk</th><th>Harga</th><th>Marketplace</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{rows.map(p=><tr key={p.id}><td className="admin-product-title"><strong>{p.name}</strong><small>{categories.find(c=>c.id===p.category_id)?.name??'—'}</small>{!p.deleted_at&&<button type="button" className="share-entry" onClick={()=>{setShare(p);window.scrollTo(0,0);}}>Caption &amp; link</button>}</td><td>{format(p.price)}</td><td className="admin-product-market">{p.marketplace}</td><td className="admin-product-status">{p.deleted_at?'Sampah':statuses[p.status]??p.status}</td><td><div className="admin-row-actions">{p.deleted_at?<button onClick={()=>void change(p,'restore')}>Pulihkan</button>:<><button onClick={()=>{setEdit(p);setMsg('');setSuccess('');}}>Edit</button><details className="row-more"><summary aria-label={'Tindakan lain untuk '+p.name}>⋯</summary><button onClick={()=>void change(p,'check')}>Tandai harga dicek</button>{p.status!=='soldout'&&<button onClick={()=>void change(p,p.status==='active'?'hidden':'active')}>{p.status==='active'?'Sembunyikan':'Tayangkan'}</button>}<button onClick={()=>void change(p,'trash')}>Hapus</button></details></>}</div></td></tr>)}</tbody></table></div>:<section className="empty"><h2>Belum ada produk yang sesuai</h2></section>}
 <nav className="admin-pagination" aria-label="Halaman produk"><span>Halaman {page}</span><button className="btn alt" disabled={pending||page<=1} onClick={()=>setPage(p=>p-1)}>Sebelumnya</button><button className="btn alt" disabled={pending||page*PRODUCT_PAGE_SIZE>=count} onClick={()=>setPage(p=>p+1)}>Berikutnya</button></nav></>}
 </>;
}
const marketplaceNames:Record<string,string>={shopee:'Shopee',tokopedia:'Tokopedia',tiktok_shop:'TikTok Shop'};
function Editor({product:p,categories,pending,save}:{product?:Product;categories:Category[];pending:boolean;save:(f:FormData)=>Promise<void>}){
 const [link,setLink]=useState(p?.affiliate_url??''),[market,setMarket]=useState(p?.marketplace??'shopee');
 const [name,setName]=useState(p?.name??''),[price,setPrice]=useState(p?.price??0),[note,setNote]=useState(p?.note??'');
 const [reviews,setReviews]=useState(p?.reviews??[]),[source,setSource]=useState(market),[stars,setStars]=useState(5),[review,setReview]=useState('');
 const [photos,setPhotos]=useState<{src:string;alt:string}[]>([]),[selected,select]=useState(0);
 const [video,setVideo]=useState(''),[message,setMessage]=useState(''),[uploading,setUploading]=useState(false);
 const [activity,setActivity]=useState<{action:string;actor_email:string|null;created_at:string}[]>([]);
 const [revision,refresh]=useState(0);
 useEffect(()=>{
  if(!p?.id)return;
  let active=true;
  void (async()=>{
   const sb=await requireAdmin();
   const entries=await sb.from('catalog_activity').select('action,actor_email,created_at').eq('product_id',p.id).order('created_at',{ascending:false}).limit(30);
   if(active&&!entries.error)setActivity(entries.data);
   const row=await sb.from('products').select('video_path').eq('id',p.id).single();
   if(row.data?.video_path){const url=await sb.storage.from('product-videos').createSignedUrl(row.data.video_path,900);if(active)setVideo(url.data?.signedUrl??'');}
  })().catch(()=>{if(active)setMessage('Media atau riwayat gagal dimuat.');});
  return()=>{active=false;};
 },[p?.id,revision]);
 async function upload(file:File){
  if(!p?.id||uploading)return;
  if(file.size>25*1024*1024||!['video/mp4','video/webm'].includes(file.type)){setMessage('Pilih MP4 atau WebM hingga 25 MB.');return;}
  setUploading(true);setMessage('');
  try{
   setMessage('Menyiapkan video…');
   const media=await prepareVideo(file);
   setMessage('Mengunggah video…');
   const sb=await requireAdmin();const path=p.id+'/'+crypto.randomUUID()+(media.type==='video/mp4'?'.mp4':'.webm');
   const bucket=sb.storage.from('product-videos');
   const stored=await bucket.upload(path,media,{contentType:media.type});if(stored.error)throw Error('Video gagal diunggah.');
   const result=await sb.from('products').update({video_path:path}).eq('id',p.id).is('deleted_at',null).select('id').single();
   if(result.error){if(/^[0-9A-Z]{5}$/.test(result.error.code))await bucket.remove([path]);throw Error('Video gagal ditautkan ke produk.');}
   setMessage('Video disimpan.');refresh(n=>n+1);
  }catch(e){setMessage(e instanceof Error?e.message:'Video gagal disimpan.');}finally{setUploading(false);}
 }
 const rating=reviews.length?reviews.reduce((n,r)=>n+r.stars,0)/reviews.length:0;
 return <div className="studio">
 <div className="studio-fields">
 <form id="studio-product" className="product-form studio-form" onSubmit={e=>{
  e.preventDefault();const form=new FormData(e.currentTarget,e.nativeEvent instanceof SubmitEvent?e.nativeEvent.submitter:null);
  if(form.has('publish'))form.set('status','active');else if(form.has('draft'))form.set('status','draft');void save(form);
 }}>
 <section className="studio-panel"><h3>1. Informasi produk</h3><div className="studio-inputs">
 <label>Nama produk<input name="name" required maxLength={200} value={name} onChange={e=>setName(e.target.value)}/></label>
 <label>Harga (Rp)<input name="price" type="number" required min={1} max={2147483647} value={price||''} onChange={e=>setPrice(Number(e.target.value))}/></label>
 <label>Marketplace<select name="marketplace" value={market} onChange={e=>setMarket(e.target.value)}>{Object.entries(marketplaceNames).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <label>Tautan afiliasi<input type="url" name="affiliate_url" value={link} required maxLength={4096} onChange={e=>{setLink(e.target.value);const m=affiliateMarketplace(e.target.value);if(m)setMarket(m);}}/></label>
 <label className="studio-wide">Deskripsi produk<textarea name="note" maxLength={3000} value={note} onChange={e=>setNote(e.target.value)}/></label>
 <label>Kategori<select name="category_id" required defaultValue={p?.category_id??''}><option value="">Pilih kategori</option>{categories.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
 <label>Status<select name="status" defaultValue={p?.status??'draft'}>{Object.entries(statuses).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
 <label>Ukuran (pisahkan koma)<input name="sizes" maxLength={500} defaultValue={p?.sizes.join(', ')}/></label><label>Warna (pisahkan koma)<input name="colors" maxLength={500} defaultValue={p?.colors.join(', ')}/></label>
 </div><input type="hidden" name="reviews" value={JSON.stringify(reviews)}/></section>
 </form>
 <section className="studio-panel"><h3>2. Foto dan video</h3>
 {p?<><Gallery id={p.id} disabled={pending} onPhotos={setPhotos} onChange={()=>refresh(n=>n+1)}/>
 <label className="studio-video">Unggah video <input type="file" accept="video/mp4,video/webm" disabled={uploading||pending} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void upload(file);}}/></label>
 {message&&<p role="status">{message}</p>}</>:<p>Simpan draf untuk mulai mengunggah foto dan video.</p>}
 </section>
 <section className="studio-panel"><h3>3. Ulasan marketplace</h3><div className="studio-inputs">
 <label>Sumber ulasan<select value={source} onChange={e=>setSource(e.target.value)}>{Object.entries(marketplaceNames).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <fieldset><legend>Penilaian</legend><div className="studio-stars">{[1,2,3,4,5].map(n=><button key={n} type="button" aria-pressed={stars===n} aria-label={n+' bintang'} onClick={()=>setStars(n)}>{n<=stars?'★':'☆'}</button>)}</div></fieldset>
 <label className="studio-wide">Isi ulasan asli<textarea value={review} maxLength={1500} onChange={e=>setReview(e.target.value)}/></label>
 <button className="btn" disabled={!review.trim()||reviews.length>=30} onClick={()=>{setReviews([...reviews,{source,stars,text:review.trim()}]);setReview('');}}>Tambah ulasan</button>
 {reviews.map((r,i)=><div className="studio-wide" key={i}><p>{r.text} · {r.stars}/5 · {marketplaceNames[r.source]}</p><button className="btn alt" onClick={()=>setReviews(reviews.filter((_,j)=>j!==i))}>Hapus ulasan {i+1}</button></div>)}
 </div></section>
 {p&&<details className="studio-panel"><summary>Riwayat produk dan unggahan</summary>{activity.length?<ul>{activity.map((event,index)=><li key={index}>{({create:'Produk dibuat',photo:'Foto diunggah',video:'Video diunggah'} as Record<string,string>)[event.action]} · {event.actor_email??'Akun tidak tercatat'} · {new Date(event.created_at).toLocaleString('id-ID')}</li>)}</ul>:<p>Belum ada riwayat yang tercatat.</p>}</details>}
 </div>
 <aside id="buyer-preview" className="studio-panel studio-preview" tabIndex={-1}><h3>Pratinjau pembeli</h3><div className="studio-preview-content">
 {photos[selected]?.src?<img className="studio-cover" src={photos[selected].src} alt={photos[selected].alt}/>:<div className="studio-cover studio-placeholder">Foto produk</div>}
 <div className="chips">{photos.map((photo,i)=><button className="studio-thumb" key={i} aria-label={'Lihat foto '+(i+1)} aria-pressed={selected===i} onClick={()=>select(i)}>{photo.src&&<img src={photo.src} alt=""/>}</button>)}</div>
 {video&&<video controls preload="metadata" src={video}/>}
 <h4>{name||'Nama produk'}</h4><strong>{price?format(price):'Harga produk'}</strong>
 {rating>0&&<p><span className="studio-rating">{'★'.repeat(Math.round(rating))}{'☆'.repeat(5-Math.round(rating))}</span> {rating.toLocaleString('id-ID',{maximumFractionDigits:1})} · {reviews.length} ulasan</p>}
 <p>{note}</p>{reviews[0]&&<blockquote>{reviews[0].text}<footer>{marketplaceNames[reviews[0].source]} · {reviews[0].stars}/5</footer></blockquote>}
 {affiliateMarketplace(link)===market&&<a className="btn" href={link} target="_blank" rel="sponsored noopener noreferrer">Beli di {marketplaceNames[market]} ↗</a>}<small>Tautan afiliasi</small>
 </div></aside></div>;
}
