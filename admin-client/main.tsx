import {brandSymbol} from '../lib/brand-mark';
import {clearSocialCallback} from './social-oauth-callback';
import {createRoot} from 'react-dom/client';
import {Component,lazy,Suspense,useEffect,useState,type ReactNode} from 'react';
import {localOrigin,onlineMode,sb,signIn,checkAdmin,requireAdmin,clearAdminStorage,publicReviewAllowed} from './auth';



import {PublicStudioReview,LoginModeSetting} from './public-studio-review';
import {OwnerVerification} from './owner-verification';
import {AccountMenu,ActivityHistory} from './account';
import {Activation} from './activation';
import {owner} from './auth';
import {Icon,type IconName} from './studio-icons';
import {Brand} from '../components/brand';
import ThemeToggle from '../components/theme-toggle';

import type {ProductShortcut} from './overview';
import {parseStorefrontSettings,recommendationSettings} from '../lib/storefront-config';
import '../app/styles/tokens.css';
import '../app/styles/base.css';
import '../app/styles/storefront.css';
import '../app/styles/admin.css';
import '../static/preview.css';
import './analytics.css';
import './studio-layout.css';
import {StudioModal} from './studio-modal';
const Products=lazy(()=>import('./products').then(m=>({default:m.Products})));
const JournalStudio=lazy(()=>import('./journal').then(m=>({default:m.JournalStudio})));
const Automation=lazy(()=>import('./automation').then(m=>({default:m.Automation})));
const SocialIntegrations=lazy(()=>import('./social-integrations').then(m=>({default:m.SocialIntegrations})));
const Analytics=lazy(()=>import('./analytics').then(m=>({default:m.Analytics})));
const Overview=lazy(()=>import('./overview').then(m=>({default:m.Overview})));
const JournalAutomation=lazy(()=>import('./journal-automation').then(m=>({default:m.JournalAutomation})));
class WorkspaceBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?<section className="panel"><p role="alert">Halaman Studio belum dapat dimuat.</p><button className="btn alt" onClick={()=>location.reload()}>Muat ulang</button></section>:this.props.children;}
}
const adminEntry=onlineMode?'/':localOrigin;
type Stage='checking'|'retry'|'reconnecting'|'login'|'mfa'|'ready'|'review';
type Row={id:string;name?:string;title?:string;status?:string;price?:number;position?:number;is_visible?:boolean};
function Admin(){
 const [activation,setActivation]=useState(()=>new URLSearchParams(location.hash.slice(1)).get('aktivasi')||'');
 const [stage,setStage]=useState<Stage>(sb?'checking':'login'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[factor,setFactor]=useState(''),[qr,setQr]=useState('');
 const task=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Permintaan gagal.');}finally{setBusy(false);}};
 const [forceLogin,setForceLogin]=useState(()=>new URLSearchParams(location.search).get('masuk')==='1');
 const sync=async()=>{const verified=await checkAdmin();const next=verified==='login'&&!forceLogin&&await publicReviewAllowed()?'review':verified;if(next==='mfa'&&sb){const r=await sb.auth.mfa.listFactors();if(r.error)throw Error('Faktor gagal dimuat.');setFactor(r.data.totp[0]?.id??'');}else{setFactor('');setQr('');}setStage(next);};
 const restore=async()=>{setStage('checking');setError('');try{await sync();}catch(e){setStage('retry');setError(e instanceof Error?e.message:'Sesi belum dapat diperiksa.');}};
 useEffect(()=>{if(activation){history.replaceState(null,'',location.pathname+location.search);return;}if(sb)void restore();},[]);
 useEffect(()=>{if(!sb)return;const {data}=sb.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){setStage('login');setFactor('');setQr('');}});return()=>data.subscription.unsubscribe();},[]);
 const logout=()=>task(async()=>{clearSocialCallback();let failed=false;try{const r=await sb?.auth.signOut({scope:'local'});failed=!!r?.error;}catch{failed=true;}finally{clearAdminStorage();setStage('login');setFactor('');setQr('');}if(failed){alert('Pencabutan sesi server belum terkonfirmasi. Sesi lokal telah dibersihkan.');location.reload();}});
 useEffect(()=>{if(stage!=='ready'&&stage!=='reconnecting'&&stage!=='retry')return;let active=true,running=false;
 const verify=async()=>{if(running||document.visibilityState==='hidden'||navigator.onLine===false)return;running=true;try{const next=await checkAdmin();if(!active)return;if(next==='ready'){if(stage!=='ready'){setStage('ready');setError('');}}else if(next==='mfa'){await sync();}else{setStage('login');setFactor('');setQr('');setError('Sesi tidak lagi sah. Masuk kembali.');}}catch{if(active){setStage(stage==='retry'?'retry':'reconnecting');setError('Koneksi verifikasi sesi terganggu. Sesi akan diperiksa ulang secara otomatis.');}}finally{running=false;}};
 const timer=setInterval(verify,stage==='ready'?60000:5000);const visible=()=>{if(document.visibilityState==='visible')void verify();};document.addEventListener('visibilitychange',visible);window.addEventListener('online',visible);
 return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',visible);window.removeEventListener('online',visible);};},[stage]);
 useEffect(()=>{if(!onlineMode)return;const path='/';if(location.pathname!==path)history.replaceState(null,'',path+location.search);},[stage]);
 if(activation)return <Activation token={activation} done={()=>{setActivation('');setStage('login');}}/>;
 if(stage==='ready'||stage==='reconnecting')return <><div hidden={stage==='reconnecting'} style={stage==='reconnecting'?{display:'none'}:undefined}><Dashboard logout={logout} error={stage==='ready'?error:''}/></div>{stage==='reconnecting'&&<main id="session-recovery" className="login admin-access studio-auth-shell"><section className="login-box"><Brand href={adminEntry}/><h1>Memulihkan koneksi Studio</h1><p role="status">Sesi sedang diperiksa ulang. Pekerjaan yang sedang Anda edit tetap tersimpan di halaman ini.</p><button className="btn alt" disabled={busy} onClick={logout}>Keluar</button></section></main>}</>;
 if(stage==='review')return <PublicStudioReview login={()=>{setForceLogin(true);setStage('login');}} closed={()=>{setForceLogin(true);setStage('login');}}/>;
 if(stage==='checking'||stage==='retry')return <main id="main-content" className="login admin-access studio-auth-shell"><section className="login-box"><Brand href={adminEntry}/><h1>{stage==='checking'?'Memeriksa sesi…':'Sesi belum dapat diperiksa'}</h1>{stage==='checking'?<p role="status">Memulihkan sesi Studio secara aman.</p>:<><p role="alert">{error}</p><button className="btn" onClick={()=>void restore()}>Coba lagi</button><button className="btn alt" disabled={busy} onClick={logout}>Keluar</button></>}</section></main>;
 return <main id="main-content" className="login admin-access"><section className="login-box"><div className="login-heading"><Brand href={adminEntry}/><ThemeToggle/></div><h1>{stage==='login'?'Masuk admin':'Verifikasi admin'}</h1><p>{onlineMode?'Gunakan akun pengelola untuk mengakses katalog.':'Panel privat lokal · OOTD'}</p>
 {!sb?<p role="alert">Panel hanya dapat dijalankan pada origin OOTD yang diizinkan dengan konfigurasi Supabase yang sah.</p>:stage==='login'?<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const email=String(f.get('email')),pass=String(f.get('password')),remember=f.get('remember-device')==='on';e.currentTarget.reset();void task(async()=>{await signIn(email,pass,remember);await restore();});}} aria-busy={busy}><label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="username" required/><label htmlFor="password">Kata sandi</label><input id="password" name="password" type="password" autoComplete="current-password" minLength={8} maxLength={1024} required/>{onlineMode&&<label className="check"><input type="checkbox" name="remember-device"/>Tetap masuk di perangkat ini</label>}<button className="btn" disabled={busy}>{busy?'Memproses…':'Masuk'}</button></form>:<>
 {!factor?<button className="btn" disabled={busy} onClick={()=>void task(async()=>{if(!sb||await checkAdmin()!=='mfa')throw Error('Sesi tidak sah.');const r=await sb.auth.mfa.enroll({factorType:'totp',issuer:'OOTD'});if(r.error)throw Error('Pendaftaran authenticator gagal.');setFactor(r.data.id);setQr(r.data.totp.qr_code);})}>Hubungkan authenticator</button>:<form onSubmit={e=>{e.preventDefault();const code=String(new FormData(e.currentTarget).get('code'));e.currentTarget.reset();void task(async()=>{if(!sb||!/^\d{6}$/.test(code))throw Error('Masukkan enam digit.');const r=await sb.auth.mfa.challengeAndVerify({factorId:factor,code});if(r.error)throw Error('Kode gagal diverifikasi.');setQr('');await sync();});}}>{qr&&<><p>Pindai dengan authenticator Anda.</p><img src={qr} width="200" height="200" alt="QR pendaftaran authenticator"/></>}<label htmlFor="code">Kode authenticator</label><input id="code" name="code" required pattern="[0-9]{6}" inputMode="numeric" maxLength={6} autoComplete="one-time-code"/><button className="btn" disabled={busy}>Verifikasi</button></form>}<button className="btn alt" disabled={busy} onClick={logout}>Keluar</button></>}
 {error&&<p role="alert">{error}</p>}{onlineMode&&<div className="access-footer"><a href="https://ootd.web.id/">← Etalase</a></div>}</section></main>;
}
function AuthenticatorSetting(){
 const [required,setRequired]=useState<boolean>();
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 useEffect(()=>{
  if(!sb)return;
  void sb.rpc('ootd_totp_required').then(r=>{
   if(r.error||typeof r.data!=='boolean')setMessage('Pengaturan authenticator gagal dimuat.');
   else setRequired(r.data);
  });
 },[]);
 async function toggle(value:boolean){
  if(!sb||busy)return;
  setBusy(true);setMessage('');
  try{
   const result=await sb.rpc('ootd_set_totp_required',{required:value});
   if(result.error)throw result.error;
   setRequired(value);setMessage(value?'Kode authenticator diwajibkan saat verifikasi sesi berikutnya.':'Kode authenticator dimatikan untuk akun ini.');
  }catch{setMessage('Pengaturan gagal disimpan. Masuk dengan kode authenticator untuk mematikannya.');}
  finally{setBusy(false);}
 }
 return <section className="panel"><h2>Keamanan akun</h2><label className="check"><input type="checkbox" role="switch" checked={required??false} disabled={required===undefined||busy} onChange={e=>void toggle(e.target.checked)}/>Wajibkan kode authenticator</label><p>Tambahkan kode verifikasi saat masuk ke akun Anda.</p>{message&&<p role="status">{message}</p>}</section>;
}
const adminTabs:[string,string,IconName][]=[['Ringkasan','ringkasan','chart'],['Produk','produk','home'],['Analytics','analytics','chart'],['Kategori','kategori','category'],['Automasi','automasi','refresh'],['Journal','journal','edit'],['Pengaturan','pengaturan','settings']];
function readAdminPage(){
 const url=new URL(location.href);
 const tab=adminTabs.find(([,slug])=>slug===(url.searchParams.get('halaman')??url.pathname.split('/')[2]))?.[0]??'Ringkasan';
 const mode=url.searchParams.get('tinjau');
 const id=url.searchParams.get('produk');
 const shortcut:ProductShortcut=tab==='Produk'?{
  mode:mode==='new'||mode==='photo'||mode==='price'?mode:undefined,
  id:id??undefined,
 }:{};
 return {tab,shortcut,draftId:url.searchParams.get('draf'),calendar:url.searchParams.get('bagian')==='kalender'};
}
function Dashboard({logout,error}:{logout:()=>void;error:string}){
 const [page,setPage]=useState(readAdminPage),[menu,setMenu]=useState(false),[rows,setRows]=useState<Row[]>([]),[settings,setSettings]=useState<ReturnType<typeof parseStorefrontSettings>|null>(null),[msg,setMsg]=useState(''),[pending,setPending]=useState(false),[revision,refresh]=useState(0);
 const {tab:requestedTab,shortcut}=page;
 const [moreOpen,setMoreOpen]=useState(false);
 const [unsaved,setUnsaved]=useState(false),[leave,setLeave]=useState<(()=>void)|null>(null);
 function guard(action:()=>void){if(unsaved)setLeave(()=>action);else action();}
 const [productArea,setProductArea]=useState<'catalog'|'sync'|'cover'>('catalog');
 const [settingsArea,setSettingsArea]=useState<'access'|'publication'|'integration'|'storefront'>(new URL(location.href).searchParams.get('bagian')==='integrasi'?'integration':'access');
 const [identity,setIdentity]=useState<{id:string;isOwner:boolean}|null>(null);
 const tab=identity?.isOwner?requestedTab:['Ringkasan','Produk','Pengaturan'].includes(requestedTab)?requestedTab:'Produk';
 useEffect(()=>{let active=true;void requireAdmin().then(c=>c.auth.getUser()).then(r=>{if(active&&r.data.user)setIdentity({id:r.data.user.id,isOwner:r.data.user.email?.toLowerCase()===owner});}).catch(()=>{});return()=>{active=false;};},[]);
 useEffect(()=>{
  const sync=()=>{setPage(readAdminPage());setMenu(false);};
  window.addEventListener('popstate',sync);
  return()=>window.removeEventListener('popstate',sync);
 },[]);
 function navigate(tab:string,shortcut:ProductShortcut={},draftId:string|null=null,calendar=false){guard(()=>{
  const url=new URL(location.href);
  url.search='';
  url.searchParams.set('halaman',adminTabs.find(([name])=>name===tab)?.[1]??'produk');
  if(shortcut.mode)url.searchParams.set('tinjau',shortcut.mode);
  if(shortcut.id)url.searchParams.set('produk',shortcut.id);
  if(draftId)url.searchParams.set('draf',draftId);
  if(calendar)url.searchParams.set('bagian','kalender');
  history.pushState(null,'',url);
  setProductArea('catalog');
  setPage({tab,shortcut,draftId,calendar});
  setMenu(false);
 });}
 useEffect(()=>{let alive=true;setRows([]);setSettings(null);setMsg('');
 // Each workspace owns its requests. Only the owner category/storefront editor
 // needs these global queries; access/security tabs do not read catalog settings.
 if(!identity?.isOwner||(tab!=='Kategori'&&(tab!=='Pengaturan'||settingsArea!=='storefront'))){setPending(false);return;}
 setPending(true);
 (async()=>{const client=await requireAdmin();
 if(tab==='Pengaturan'){const r=await client.from('settings').select('key,value').in('key',['hero_title','hero_description','affiliate_disclosure','quick_filters']);if(r.error)throw Error('Pengaturan gagal dimuat.');if(alive)setSettings(parseStorefrontSettings(r.data));}
 else{const query=client.from('categories').select('id,name,position,is_visible').order('position');const r=await query.limit(100);if(r.error)throw Error('Daftar gagal dimuat.');if(alive)setRows(r.data);}
 })().catch(e=>{if(alive)setMsg(e.message);}).finally(()=>{if(alive)setPending(false);});return()=>{alive=false;};},[tab,revision,identity?.isOwner,settingsArea]);
 async function saveCategory(f:FormData,id?:string){if(pending)return;setPending(true);setMsg('');try{const client=await requireAdmin();const name=String(f.get('name')??'').trim(),position=String(f.get('position')??'');if(!name||name.length>100||!/^\d{1,9}$/.test(position))throw Error('Periksa nama dan urutan.');const v={name,position:Number(position),is_visible:f.has('visible')};const slug=(name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'kategori')+'-'+crypto.randomUUID().slice(0,8);const r=id?await client.from('categories').update(v).eq('id',id).select('id').single():await client.from('categories').insert({...v,slug});if(r.error)throw Error('Kategori gagal disimpan.');refresh(n=>n+1);}catch(e){setMsg(e instanceof Error?e.message:'Gagal menyimpan.');}finally{setPending(false);}}
 async function saveSettings(f:FormData){if(pending||!identity?.isOwner||!settings)return;setPending(true);setMsg('');try{const client=await requireAdmin();const title=String(f.get('title')??'').trim(),description=String(f.get('description')??'').trim();if(!title||title.length>120||!description||description.length>500)throw Error('Periksa isian.');const r=await client.from('settings').upsert([{key:'hero_title',value:title},{key:'hero_description',value:description},{key:'affiliate_disclosure',value:f.has('disclosure')},{key:'quick_filters',value:recommendationSettings(settings.quickFilters,f.has('recommendations'))}],{onConflict:'key'});if(r.error)throw Error('Pengaturan gagal disimpan.');refresh(n=>n+1);}catch(e){setMsg(e instanceof Error?e.message:'Gagal menyimpan.');}finally{setPending(false);}}
 const categoryForm=(r?:Row)=><form className="category-form" onSubmit={e=>{e.preventDefault();void saveCategory(new FormData(e.currentTarget),r?.id);}}><label>Nama kategori<input name="name" defaultValue={r?.name} maxLength={100} required/></label><label>Urutan<input type="number" name="position" min={0} max={999999999} defaultValue={r?.position??0} required/></label><label><input type="checkbox" name="visible" defaultChecked={r?.is_visible??true}/> Tayang</label><button className="btn" disabled={pending}>{r?'Simpan':'Tambah kategori'}</button></form>;
 const destinations: {label:string; target:string; icon:IconName; active:boolean}[]=[
  {label:'Ringkasan',target:'Ringkasan',icon:'home',active:tab==='Ringkasan'},
  {label:identity?.isOwner?'Produk':'Produk & Copas',target:'Produk',icon:'hanger',active:tab==='Produk'},
  ...(identity?.isOwner?[{label:'Konten',target:'Automasi',icon:'edit' as const,active:tab==='Journal'||tab==='Automasi'}]:[]),
 ];
 const moreDestinations: {label:string; target:string; icon:IconName; description:string}[]=[
  ...(identity?.isOwner?[
   {label:'Analitik',target:'Analytics',icon:'chart' as const,description:'Tampilan, klik, dan performa produk'},
   {label:'Kategori',target:'Kategori',icon:'category' as const,description:'Atur kategori dan urutan etalase'},
  ]:[]),
  {label:identity?.isOwner?'Pengaturan':'Keamanan akun',target:'Pengaturan',icon:'settings',description:identity?.isOwner?'Akses tim, publikasi, dan integrasi':'Pengaturan keamanan akun sendiri'},
 ];
 const moreActive=moreDestinations.some(destination=>destination.target===tab);
 return <div className="admin admin-workspace studio-redesign">
  <aside className="admin-sidebar">
   <a className="studio-brand" href={adminEntry} aria-label="OOTD Studio" onClick={e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();navigate('Ringkasan');}}}>
    <span className="studio-brand-icon" dangerouslySetInnerHTML={{__html:brandSymbol}}/><b>OOTD Studio</b>
   </a>
   <button type="button" className="chip admin-menu-toggle" aria-expanded={menu} aria-controls="studio-utilities" aria-label="Menu Studio" onClick={()=>setMenu(!menu)}><Icon name="menu"/></button>
   <nav id="admin-navigation" className="admin-nav" aria-label="Navigasi admin" data-count={destinations.length+1}>
    {destinations.map(({label,target,icon,active})=><button key={target} type="button" className="chip" aria-label={label} aria-current={active?'page':undefined} onClick={()=>navigate(target)}>
     <span className="admin-nav-icon"><Icon name={icon}/></span><span className="studio-nav-label">{label}</span>
    </button>)}
    <button type="button" className="chip" aria-label="Lainnya" aria-haspopup="dialog" aria-current={moreActive?'page':undefined} onClick={()=>setMoreOpen(true)}>
     <span className="admin-nav-icon"><Icon name="more"/></span><span className="studio-nav-label">Lainnya</span>
    </button>
   </nav>
   <div className="admin-controls" id="studio-utilities" data-expanded={menu}><a href="https://ootd.web.id" target="_blank" rel="noopener" className="btn alt">Buka etalase</a><ThemeToggle/></div>
   <div className="studio-account-slot"><AccountMenu logout={()=>guard(logout)} security={()=>navigate('Pengaturan')}/></div>
  </aside>
  <main id="main-content">
   {moreOpen&&<StudioModal title="Lainnya" sheet close={()=>setMoreOpen(false)}>
    <div className="studio-more-links">{moreDestinations.map(({label,target,icon,description})=><button key={target} type="button" className="studio-menu-tile" aria-label={label} aria-current={tab===target?'page':undefined} onClick={()=>{setMoreOpen(false);navigate(target);}}>
     <span className="studio-feature-icon"><Icon name={icon}/></span><span><strong>{label}</strong><small>{description}</small></span><span aria-hidden="true">›</span>
    </button>)}</div>
   </StudioModal>}{leave&&<StudioModal title="Tinggalkan perubahan yang belum disimpan?" close={()=>setLeave(null)}><div className="chips"><button className="btn alt" onClick={()=>setLeave(null)}>Batal</button><button className="btn" onClick={()=>{setLeave(null);setUnsaved(false);leave();}}>Tinggalkan</button></div></StudioModal>}<div className="section-head studio-page-heading"><div><h1>{tab==='Automasi'||tab==='Journal'?'Konten':tab==='Analytics'?'Analitik':tab}</h1></div>{tab==='Produk'&&identity?.isOwner&&<button className="btn alt" onClick={()=>navigate('Kategori')}>Kelola kategori</button>}{tab==='Ringkasan'&&<button className="btn admin-primary" onClick={()=>navigate('Produk',{mode:'new'})}>＋ Tambah produk</button>}</div>{(error||msg)&&<p role="alert">{error||msg}</p>}{pending&&<p role="status">Memuat…</p>}
 <WorkspaceBoundary key={tab}><Suspense fallback={<p role="status">Memuat halaman…</p>}>
 {tab==='Ringkasan'&&identity&&(identity.isOwner?<Overview analytics={()=>navigate('Analytics')} content={id=>navigate('Automasi',{},id)} calendar={()=>navigate('Automasi',{},null,true)} open={target=>navigate('Produk',target)}/>:<ActivityHistory identity={identity}/>)}
 {(tab==='Journal'||tab==='Automasi')&&identity?.isOwner&&<div className="studio-subnav" role="group" aria-label="Bagian konten"><button type="button" aria-pressed={tab==='Journal'} onClick={()=>navigate('Journal')}>Journal</button><button type="button" aria-pressed={tab==='Automasi'&&!page.calendar} onClick={()=>navigate('Automasi')}>Sosial</button><button type="button" aria-pressed={tab==='Automasi'&&page.calendar} onClick={()=>navigate('Automasi',{},null,true)}>Kalender</button></div>}
 {tab==='Journal'&&(identity?.isOwner?<JournalStudio onUnsavedChange={setUnsaved}/>:identity?<p role="alert">Halaman ini hanya tersedia untuk Owner.</p>:null)}
  {tab==='Analytics'&&(identity?.isOwner?<Analytics open={id=>navigate('Produk',{id})}/>:identity?<p role="alert">Halaman ini hanya tersedia untuk Owner.</p>:null)}
 {tab==='Kategori'&&identity?.isOwner&&<><div className="studio-category-layout"><section className="panel"><h2>Kategori baru</h2>{categoryForm()}</section><section className="panel"><h2>Daftar kategori</h2>{rows.map(r=><details className="studio-category-row" key={r.id}><summary><strong>{r.name}</strong><small className="studio-state" data-state={r.is_visible?'published':'draft'}>{r.is_visible?'Tayang':'Tersembunyi'}</small></summary>{categoryForm(r)}</details>)}{!pending&&rows.length===0&&<p>Belum ada kategori.</p>}</section></div></>}
 {tab==='Automasi'&&(identity?.isOwner?<OwnerVerification><Automation key={String(page.calendar)+page.draftId} initialDraft={page.draftId} area={page.calendar?'calendar':'content'}/></OwnerVerification>:identity?<p role="alert">Halaman ini hanya tersedia untuk Owner.</p>:null)}
 {tab==='Produk'&&<>{identity?.isOwner&&<div className="studio-subnav" aria-label="Bagian produk">{([['catalog','Katalog'],['sync','Pembaruan harga'],['cover','Lookbook']] as const).map(([key,label])=><button type="button" key={key} aria-pressed={productArea===key} onClick={()=>guard(()=>setProductArea(key))}>{label}</button>)}</div>}{productArea==='catalog'||!identity?.isOwner?identity?<Products account={identity.id} contributor={!identity.isOwner} key={identity.id+JSON.stringify(shortcut)+String(identity.isOwner)} shortcut={shortcut} onUnsavedChange={setUnsaved}/>:<p role="status">Memeriksa akses…</p>:<OwnerVerification><Automation key={productArea} area={productArea}/></OwnerVerification>}</>}
 {tab==='Pengaturan'&&<div className="studio-subnav studio-settings-nav" aria-label="Bagian pengaturan">{([
  ['storefront','Etalase','home'],
  ['publication','Publikasi & suara','edit'],
  ['integration','Integrasi','link'],
  ['access','Akses tim','user'],
 ] as const).filter(([key])=>key==='access'||identity?.isOwner).map(([key,label,icon])=><button type="button" key={key} aria-pressed={settingsArea===key} onClick={()=>setSettingsArea(key)}><Icon name={icon}/>{label}</button>)}</div>}
 {tab==='Pengaturan'&&settingsArea==='publication'&&identity?.isOwner&&<><JournalAutomation/><OwnerVerification><Automation area="settings"/></OwnerVerification><p className="muted">Narasi dibuat dari draf tersimpan. Kelola status dan pratinjau di editor artikel.</p></>}
 {tab==='Pengaturan'&&settingsArea==='integration'&&identity?.isOwner&&<OwnerVerification><SocialIntegrations/></OwnerVerification>}
 {tab==='Pengaturan'&&(settingsArea==='access'||!identity?.isOwner)&&<>{identity?.isOwner&&<LoginModeSetting/>}<AuthenticatorSetting/></>}
 {tab==='Pengaturan'&&settingsArea==='storefront'&&identity?.isOwner&&settings&&<form className="product-form panel" onSubmit={e=>{e.preventDefault();void saveSettings(new FormData(e.currentTarget));}}><h2>Beranda etalase</h2><label>Judul utama<input name="title" defaultValue={settings.title} maxLength={120} required/></label><label>Paragraf pembuka<textarea name="description" defaultValue={settings.description} maxLength={500} required/></label><label className="check"><input type="checkbox" name="disclosure" defaultChecked={settings.disclosure}/> Catatan afiliasi</label><label className="check"><input type="checkbox" name="recommendations" defaultChecked={settings.recommendations}/> Rekomendasi personal (Untukmu)</label><p className="muted">Berdasarkan produk yang disimpan pengunjung, tanpa riwayat kunjungan.</p><button className="btn" disabled={pending}>Simpan</button></form>}
 </Suspense></WorkspaceBoundary></main></div>;
}
createRoot(document.getElementById('root')!).render(<Admin/>);

import './research-review.css';
