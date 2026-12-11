import {useEffect,useState} from 'react';
import {publicStudio,publicReviewAllowed,requireAdmin} from './auth';
import {Icon,type IconName} from './studio-icons';
import ThemeToggle from '../components/theme-toggle';
import {brandMark,brandName} from '../lib/brand-mark';
import {cardTitle} from '../lib/storefront-labels';
import {photoUrl,productUrl} from '../lib/seo-content';
import {StudioModal} from './studio-modal';
type Product={id:string;name:string;price:number;slug:string;category_id:string;marketplace:string;product_images:{id:string;position:number}[]};
type Category={id:string;name:string};
const tabs:[string,string,IconName][]=[['Ringkasan','ringkasan','chart'],['Produk','produk','home'],['Kategori','kategori','category'],['Konten','automasi','refresh'],['Analitik','analytics','chart'],['Pengaturan','pengaturan','settings']];
export function LoginModeSetting(){
 const [required,setRequired]=useState<boolean>(),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{void requireAdmin().then(c=>c.rpc('ootd_studio_login_required')).then(r=>{if(r.error||typeof r.data!=='boolean')throw Error();setRequired(r.data);}).catch(()=>setMessage('Pengaturan akses belum tersedia.'));},[]);
 async function save(value:boolean){if(busy)return;setBusy(true);setMessage('');try{const c=await requireAdmin();const r=await c.rpc('ootd_set_studio_login_required',{required:value});if(r.error||r.data!==true)throw Error();setRequired(value);setConfirm(false);setMessage(value?'Login wajib kembali.':'Mode review publik aktif. Buka Studio di jendela privat tanpa login.');}catch{setMessage('Gagal menyimpan pengaturan akses.');}finally{setBusy(false);}}
 return <section className="panel"><h2>Akses Studio</h2><label className="check"><input type="checkbox" role="switch" checked={required??true} disabled={required===undefined||busy} onChange={e=>e.target.checked?void save(true):setConfirm(true)}/> Wajib login admin</label><small>ON: masuk dengan akun admin. OFF: pengunjung dapat membuka tampilan Studio untuk review UI tanpa masuk. Perubahan data, token, publikasi dan pengaturan keamanan tetap membutuhkan akun sah.</small>{message&&<p role="status">{message}</p>}{confirm&&<StudioModal title="Buka akses review publik?" close={()=>setConfirm(false)}><p>Siapa pun dapat melihat halaman review Studio. Hanya data etalase yang sudah publik tersedia; akses admin dan API tetap dilindungi.</p><div className="chips"><button className="btn" disabled={busy} onClick={()=>void save(false)}>Aktifkan mode publik</button><button className="btn alt" disabled={busy} onClick={()=>setConfirm(false)}>Batal</button></div></StudioModal>}</section>;
}
const settingsTabs=['Etalase','Publikasi & suara','Integrasi','Akses tim'] as const;
type SettingsTab=typeof settingsTabs[number];
const channels=[['Meta','facebook'],['Threads','threads'],['Pinterest','pinterest']] as const;
function PreviewSettings(){
 const [section,setSection]=useState<SettingsTab>('Etalase');
 const [provider,setProvider]=useState<string|null>(null);
 const [technical,setTechnical]=useState(false);
 return <>
  <div className="chips" role="group" aria-label="Bagian pengaturan">{settingsTabs.map(tab=><button key={tab} type="button" className="chip" aria-pressed={section===tab} onClick={()=>{setSection(tab);setProvider(null);setTechnical(false);}}>{tab}</button>)}</div>
  {section==='Integrasi'?<section className="social-connect pinterest-page" aria-label="Pratinjau integrasi">
   {!provider?<div className="panel social-connect-card">{channels.map(([label,icon])=><div key={label} className="social-connect-group pinterest-entry"><div className="social-connect-account"><span className="social-connect-icon"><Icon name={icon}/></span><div className="social-connect-identity"><strong>{label}</strong><small>Akun contoh</small></div></div><button type="button" className="btn alt" aria-label={'Buka pengaturan '+label} onClick={()=>setProvider(label)}>›</button></div>)}</div>:<>
     <header className="pinterest-page-heading"><button type="button" className="btn alt" aria-label="Kembali ke integrasi" onClick={()=>{if(technical)setTechnical(false);else setProvider(null);}}>←</button><h2>{technical?'Pengaturan lanjutan':provider}</h2></header>
     {technical?<div className="panel product-form"><label>App ID<input value="" placeholder="—" disabled/></label><label>Redirect URI<input value="" placeholder="—" disabled/></label><label>Kunci rahasia aplikasi<input type="password" value="" placeholder="—" disabled/></label></div>:<>
      <div className="panel social-connect-group"><strong>Akun contoh</strong></div>
      {provider==='Pinterest'?<><button className="btn" disabled>Buat Pin Uji</button><div className="panel"><h3>Jadwal harian</h3><p>Board inspirasi · —</p><p>Board produk · —</p><button className="btn alt" disabled>Ubah board</button></div></>:<div className="panel"><dl className="social-connect-meta"><div><dt>Token</dt><dd>—</dd></div><div><dt>Terakhir diperiksa</dt><dd>—</dd></div></dl><button className="btn alt" disabled>Cek token</button></div>}
      <button type="button" className="btn alt pinterest-advanced-link" onClick={()=>setTechnical(true)}>Pengaturan lanjutan <span aria-hidden="true">›</span></button>
     </>}
   </>}
  </section>:<section className="panel">
   {section==='Etalase'?<><h2>Akses Studio</h2><label className="check"><input type="checkbox" role="switch" disabled/> Wajib login admin</label><h3>Keamanan akun</h3><label className="check"><input type="checkbox" role="switch" disabled/> Kode authenticator</label></>:section==='Akses tim'?<><h2>Anggota tim</h2><p>Belum ada data di pratinjau.</p><button className="btn" disabled>Tambah anggota</button></>:<><h2>Publikasi otomatis</h2><label className="check"><input type="checkbox" role="switch" disabled/> Terbitkan otomatis</label><h3>Suara Journal</h3><label className="check"><input type="checkbox" role="switch" disabled/> Audio artikel</label></>}
  </section>}
 </>;
}
function PreviewContent(){
 const [tab,setTab]=useState('Sosial');
 return <><div className="chips" role="group" aria-label="Bagian konten">{['Sosial','Kalender','Journal'].map(t=><button key={t} className="chip" type="button" aria-pressed={t===tab} onClick={()=>setTab(t)}>{t}</button>)}</div>
 <section className="panel"><div className="section-head"><h2>{tab==='Sosial'?'Antrean konten':tab==='Kalender'?'Kalender publikasi':'Artikel Journal'}</h2><button className="btn alt" disabled>Muat ulang</button></div>
 {tab==='Kalender'?<label>Tanggal <input type="date"/></label>:<div className="chips" role="group" aria-label="Status konten">{['Semua','Draf','Terjadwal','Terbit'].map(t=><span key={t} className="chip">{t}</span>)}</div>}
 <p>Tidak ada data di pratinjau.</p></section></>;
}
export function PublicStudioReview({login,closed}:{login:()=>void;closed:()=>void}){
 const initial=()=>tabs.find(t=>t[1]===new URLSearchParams(location.search).get('halaman'))?.[1]??'produk';
 const [tab,setTab]=useState(initial),[menu,setMenu]=useState(false),[products,setProducts]=useState<Product[]>([]),[categories,setCategories]=useState<Category[]>([]),[search,setSearch]=useState(''),[category,setCategory]=useState(''),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{let active=true;const verify=async()=>{if(!await publicReviewAllowed()&&active)closed();};const timer=window.setInterval(()=>void verify(),15000);const visible=()=>{if(document.visibilityState==='visible')void verify();};const pop=()=>setTab(initial());window.addEventListener('popstate',pop);document.addEventListener('visibilitychange',visible);return()=>{active=false;window.clearInterval(timer);window.removeEventListener('popstate',pop);document.removeEventListener('visibilitychange',visible);};},[]);
 useEffect(()=>{let alive=true;void(async()=>{if(!publicStudio)throw Error();const [p,c]=await Promise.all([publicStudio.from('products').select('id,name,price,slug,category_id,marketplace,product_images(id,position)').eq('status','active').is('deleted_at',null).order('created_at',{ascending:false}).limit(100),publicStudio.from('categories').select('id,name').eq('is_visible',true).order('position').limit(100)]);if(p.error||c.error)throw Error();if(alive){setProducts(p.data);setCategories(c.data);}})().catch(()=>{if(alive)setError('Data etalase belum dapat dimuat.');}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[]);
 function navigate(next:string){const u=new URL(location.href);u.searchParams.set('halaman',next);history.pushState(null,'',u);setTab(next);setMenu(false);}
 const rows=products.filter(p=>(!category||p.category_id===category)&&p.name.toLowerCase().includes(search.toLowerCase()));
 return <div className="admin admin-workspace studio-public-review"><aside className="admin-sidebar"><a className="studio-brand" href="/" aria-label={brandName+" Studio"} dangerouslySetInnerHTML={{__html:brandMark}}/><button className="chip admin-menu-toggle" aria-expanded={menu} aria-label="Menu Studio" onClick={()=>setMenu(v=>!v)}><Icon name="menu"/></button><nav className="admin-nav" data-owner={true} data-expanded={menu} aria-label="Navigasi Studio">{tabs.filter(t=>t[1]!=='kategori').map(([name,slug,icon])=><button key={slug} className="chip" aria-current={(tab===slug||(tab==='kategori'&&slug==='produk'))?'page':undefined} onClick={()=>navigate(slug)}><span className="admin-nav-icon"><Icon name={icon}/></span>{name}</button>)}</nav><div className="admin-controls" data-expanded={menu}><a href="https://ootd.web.id" className="btn alt">Buka etalase</a><ThemeToggle/></div><div className="studio-account-slot"><button className="btn alt" onClick={login}>Masuk admin</button></div></aside><main id="main-content"><div className="section-head studio-page-heading"><div><span className="studio-eyebrow">Pratinjau Studio · hanya baca</span><h1>{tabs.find(t=>t[1]===tab)?.[0]}</h1></div></div>{error&&<p role="status">{error}</p>}{loading&&<p role="status">Memuat etalase…</p>}
 {tab==='produk'&&<><div className="panel studio-review-toolbar"><label><span className="visually-hidden">Cari produk</span><input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cari nama produk"/></label><label><span className="visually-hidden">Kategori</span><select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Semua kategori</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><button className="btn alt" onClick={()=>navigate('kategori')}>Lihat kategori</button></div>{!loading&&!error&&!rows.length&&<p role="status">Tidak ada produk yang cocok.</p>}<div className="studio-review-products">{rows.map(p=><a className="studio-review-product" key={p.id} href={productUrl(p.slug)} target="_blank" rel="noopener noreferrer"><span className="studio-review-photo" aria-hidden="true">{p.product_images?.length>0&&<img src={photoUrl([...p.product_images].sort((a,b)=>a.position-b.position)[0].id)} alt="" loading="lazy" width="52" height="52"/>}</span><span><strong>{cardTitle(p.name)}</strong><small>Rp{p.price.toLocaleString('id-ID')} · {p.marketplace}</small></span><span className="studio-review-status">Aktif</span></a>)}</div></>}
 {tab==='ringkasan'&&<div className="overview"><div className="overview-stats"><section><h2>Terbit hari ini</h2><strong>—</strong></section><section><h2>Perlu tindakan</h2><strong>—</strong></section></div><section className="overview-card"><h2>Jadwal hari ini</h2><button className="btn alt" onClick={()=>navigate('automasi')}>Lihat konten</button></section></div>}
 {tab==='kategori'&&<section className="panel"><div className="section-head"></div>{categories.map(c=><div className="automation-event" key={c.id}>{c.name}</div>)}</section>}
 {tab==='automasi'&&<PreviewContent/>}
 {tab==='analytics'&&<div className="overview"><div className="overview-stats"><section><h2>Tampilan</h2><strong>—</strong></section><section><h2>Klik marketplace</h2><strong>—</strong></section></div><section className="overview-card"><h2>Performa</h2><p>Tidak ada data di pratinjau.</p></section></div>}
 {tab==='pengaturan'&&<PreviewSettings/>}
 </main></div>;
}
