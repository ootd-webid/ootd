import {useEffect,useState} from 'react';
import {z} from 'zod';
import {requireAdmin} from './auth';
import {Gallery} from './gallery';
import {productInput,affiliateMarketplace} from '../lib/product-input';
import {PRODUCT_PAGE_SIZE} from '../lib/admin-ui';
type Category={id:string;name:string};
type Product={id:string;name:string;affiliate_url:string;marketplace:string;category_id:string;price:number;note:string;sizes:string[];colors:string[];status:string;price_checked_at:string|null;deleted_at:string|null};
const statuses:Record<string,string>={draft:'Draf',active:'Tayang',hidden:'Tersembunyi',soldout:'Habis'};
const format=(n:number)=>'Rp'+n.toLocaleString('id-ID');
export function Products(){
 const [rows,setRows]=useState<Product[]>([]),[categories,setCategories]=useState<Category[]>([]),[count,setCount]=useState(0),[page,setPage]=useState(1),[query,setQuery]=useState(''),[search,setSearch]=useState(''),[status,setStatus]=useState(''),[category,setCategory]=useState(''),[sort,setSort]=useState('baru'),[edit,setEdit]=useState<Product|'new'|null>(null),[pending,setPending]=useState(true),[msg,setMsg]=useState(''),[success,setSuccess]=useState(''),[revision,reload]=useState(0);
 useEffect(()=>{let alive=true;setPending(true);setRows([]);setCount(0);setMsg('');
 (async()=>{const sb=await requireAdmin();let q=sb.from('products').select('id,name,affiliate_url,marketplace,category_id,price,note,sizes,colors,status,price_checked_at,deleted_at',{count:'exact'});
 q=status==='sampah'?q.gte('deleted_at',new Date(Date.now()-30*86400000).toISOString()):q.is('deleted_at',null);
 if(status&&status!=='sampah')q=q.eq('status',status);
 if(category)q=q.eq('category_id',category);
 if(search)q=q.ilike('name','%'+search.replace(/[\\%_]/g,'\\$&')+'%');
 const [p,c]=await Promise.all([q.order(sort==='baru'?'created_at':sort.startsWith('harga')?'price':'name',{ascending:!['baru','harga-tinggi'].includes(sort)}).order('id').range((page-1)*PRODUCT_PAGE_SIZE,page*PRODUCT_PAGE_SIZE-1),sb.from('categories').select('id,name').order('position').order('id')]);
 if(p.error||c.error)throw Error('Daftar produk atau kategori gagal dimuat.');
 if(alive){setRows(p.data);setCategories(c.data);setCount(p.count??0);}
 })().catch(()=>{if(alive)setMsg('Daftar produk gagal dimuat. Periksa sesi dan koneksi.');}).finally(()=>{if(alive)setPending(false);});return()=>{alive=false;};
 },[page,search,status,category,sort,revision]);
 async function save(f:FormData){
  if(pending||!edit)return;setPending(true);setMsg('');setSuccess('');
  try{
   const p=productInput.safeParse(Object.fromEntries(f));if(!p.success)throw Error('Periksa nama, harga, kategori, status dan tautan sesuai marketplace.');
   const sb=await requireAdmin();const old=edit==='new'?null:edit;
   const values={...p.data,...(!old||old.price!==p.data.price?{price_checked_at:new Date().toISOString()}:{})};
   const slug=(p.data.name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'produk')+'-'+crypto.randomUUID().slice(0,8);
   const r=old?await sb.from('products').update(values).eq('id',old.id).is('deleted_at',null).select('id').single():await sb.from('products').insert({...values,slug}).select('id').single();
   if(r.error)throw Error('Produk gagal disimpan. Periksa kategori dan coba lagi.');
   if(old){setEdit(null);setPage(1);reload(n=>n+1);}else{setEdit({...p.data,id:r.data!.id,price_checked_at:values.price_checked_at??null,deleted_at:null});}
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
 return <>
 {msg&&<p role="alert">{msg}</p>}{success&&<p role="status">{success}</p>}
 {edit?<section className="panel"><div className="section-head"><h2>{edit==='new'?'Tambah produk':'Edit produk'}</h2><button className="btn alt" disabled={pending} onClick={()=>{setEdit(null);setMsg('');}}>Kembali</button></div><Editor key={edit==='new'?'new':edit.id} product={edit==='new'?undefined:edit} categories={categories} pending={pending} save={save}/>{edit==='new'?<p>Simpan produk terlebih dahulu untuk mengunggah foto.</p>:<Gallery key={edit.id} id={edit.id} disabled={pending}/>}<p>Pengisian otomatis dari tautan belum tersedia di panel ini.</p></section>:<>
 <div className="section-head"><span>{count} produk</span><button className="btn" disabled={pending||!categories.length} onClick={()=>{setEdit('new');setMsg('');setSuccess('');}}>Tambah produk</button></div>
 {!pending&&!categories.length&&<p>Tambahkan kategori terlebih dahulu.</p>}
 <form className="category-form panel admin-filters" onSubmit={e=>{e.preventDefault();setSearch(query.trim().slice(0,200));setPage(1);}}>
 <label>Cari produk<input value={query} maxLength={200} onChange={e=>setQuery(e.target.value)}/></label>
 <label>Kategori<select value={category} onChange={e=>{setCategory(e.target.value);setPage(1);}}><option value="">Semua kategori</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <label>Status<select value={status} onChange={e=>{setStatus(e.target.value);setPage(1);}}><option value="">Semua status</option>{Object.entries(statuses).map(([v,l])=><option key={v} value={v}>{l}</option>)}<option value="sampah">Sampah (30 hari)</option></select></label>
 <label>Urutkan<select value={sort} onChange={e=>{setSort(e.target.value);setPage(1);}}><option value="baru">Terbaru</option><option value="nama">Nama</option><option value="harga">Harga terendah</option><option value="harga-tinggi">Harga tertinggi</option></select></label>
 <button className="btn alt" disabled={pending}>Cari</button><button type="button" className="btn alt" onClick={()=>{setQuery('');setSearch('');setStatus('');setCategory('');setSort('baru');setPage(1);}}>Hapus filter</button></form>
 {pending?<p role="status">Memuat produk…</p>:rows.length?<div className="catalog-scroll product-list"><table><thead><tr><th>Nama</th><th>Kategori</th><th>Harga</th><th>Marketplace</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{rows.map(p=><tr key={p.id}><td>{p.name}</td><td>{categories.find(c=>c.id===p.category_id)?.name??'—'}</td><td>{format(p.price)}</td><td>{p.marketplace}</td><td>{p.deleted_at?'Sampah':statuses[p.status]??p.status}</td><td><div className="admin-row-actions">{p.deleted_at?<button onClick={()=>void change(p,'restore')}>Pulihkan</button>:<><button onClick={()=>{setEdit(p);setMsg('');setSuccess('');}}>Edit</button><button onClick={()=>void change(p,'check')}>Harga dicek</button>{p.status!=='soldout'&&<button onClick={()=>void change(p,p.status==='active'?'hidden':'active')}>{p.status==='active'?'Sembunyikan':'Tayangkan'}</button>}<button onClick={()=>void change(p,'trash')}>Hapus</button></>}</div></td></tr>)}</tbody></table></div>:<section className="empty"><h2>Belum ada produk yang sesuai</h2></section>}
 <nav className="admin-pagination" aria-label="Halaman produk"><span>Halaman {page}</span><button className="btn alt" disabled={pending||page<=1} onClick={()=>setPage(p=>p-1)}>Sebelumnya</button><button className="btn alt" disabled={pending||page*PRODUCT_PAGE_SIZE>=count} onClick={()=>setPage(p=>p+1)}>Berikutnya</button></nav></>}
 </>;
}
function Editor({product:p,categories,pending,save}:{product?:Product;categories:Category[];pending:boolean;save:(f:FormData)=>Promise<void>}){
 const [link,setLink]=useState(p?.affiliate_url??''),[market,setMarket]=useState(p?.marketplace??'shopee');
 return <form className="product-form" onSubmit={e=>{e.preventDefault();void save(new FormData(e.currentTarget));}}>
 <label>Tautan afiliasi<input type="url" name="affiliate_url" value={link} required maxLength={4096} onChange={e=>{setLink(e.target.value);const m=affiliateMarketplace(e.target.value);if(m)setMarket(m);}}/></label>
 <label>Marketplace<select name="marketplace" value={market} onChange={e=>setMarket(e.target.value)}><option value="shopee">Shopee</option><option value="tokopedia">Tokopedia</option><option value="tiktok_shop">TikTok Shop</option></select></label>
 <label>Nama produk<input name="name" required maxLength={200} defaultValue={p?.name}/></label><label>Kategori<select name="category_id" required defaultValue={p?.category_id??''}><option value="">Pilih kategori</option>{categories.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
 <label>Harga (Rp)<input name="price" type="number" required min={1} max={2147483647} defaultValue={p?.price}/></label>
 <label>Alasan kurator<textarea name="note" maxLength={3000} defaultValue={p?.note}/></label><label>Ukuran (pisahkan koma)<input name="sizes" maxLength={500} defaultValue={p?.sizes.join(', ')}/></label><label>Warna (pisahkan koma)<input name="colors" maxLength={500} defaultValue={p?.colors.join(', ')}/></label>
 <label>Status<select name="status" defaultValue={p?.status??'draft'}>{Object.entries(statuses).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><button className="btn" disabled={pending}>{pending?'Menyimpan…':'Simpan produk'}</button></form>;
}
