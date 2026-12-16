import {StudioNotice} from './studio-notice';
import {StudioHelp} from './studio-help';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {requestSocial} from './studio-data';
import {Icon} from './studio-icons';
import {StudioModal} from './studio-modal';
import {takeSocialCallback} from './social-oauth-callback';
import './social-integrations.css';
type Provider='meta'|'threads'|'pinterest';
type MetaConnection={state:string;page_name:string|null;instagram_username:string|null;expires_at:string|null;data_expires_at:string|null;checked_at:string|null};
type ThreadsConnection={state:string;username:string|null;expires_at:string|null;checked_at:string|null;enabled:boolean};
type PinterestConnection={affiliate_board_id?:string|null;affiliate_board_name?:string|null;publishing_enabled?:boolean;board_name?:string|null;board_id?:string|null;state:string;username:string|null;account_type:string|null;expires_at:string|null;checked_at:string|null};
type OAuthConfig={app_id:string;redirect_uri:string;configured:boolean;revision:number;login_config_id:string|null;verified_at:string|null;ready:boolean};
type Health={state:string;code:string|null;checked_at:string|null;last_success_at:string|null;running:boolean;expired_lease:boolean};
type MetaSnapshot={connection:MetaConnection;oauth_config?:OAuthConfig;health?:Health|null};
type ThreadsSnapshot={connection:ThreadsConnection;oauth_config?:OAuthConfig;health?:Health|null};
type PinterestSlot={at_time:string;stage:'TOFU'|'MOFU'|'BOFU';label:string};
type PinterestSnapshot={standard_ready?:boolean;connection:PinterestConnection;oauth_config?:OAuthConfig;slots?:PinterestSlot[]};
const connectionErrors:Record<string,string>={oauth_not_ready:'OAuth belum diaktifkan. Gunakan koneksi yang sudah tersimpan.',oauth_start_rejected:'Terlalu banyak percobaan atau sesi berubah. Coba lagi nanti.',oauth_state_expired_or_used:'Otorisasi kedaluwarsa atau sudah digunakan. Hubungkan ulang dari Studio.',oauth_app_not_configured:'Konfigurasi App Secret diperlukan terlebih dahulu.',oauth_session_invalid:'Sesi berubah. Masuk kembali dan mulai otorisasi baru.',oauth_account_invalid:'Identitas akun Threads tidak valid.',oauth_token_invalid:'Meta tidak mengembalikan token yang valid.',oauth_input_invalid:'Respons otorisasi tidak valid.',threads_connection_changed:'Koneksi sudah berubah. Mulai otorisasi baru.',threads_debug_missing:'Meta tidak mengembalikan metadata token. Buat token baru melalui Generator Token Pengguna.',threads_token_invalid:'Token Threads ditolak atau sudah tidak valid.',threads_app_mismatch:'Token bukan milik aplikasi OOTD Studio.',threads_basic_missing:'Token belum memiliki izin threads_basic.',threads_publish_scope_missing:'Token belum memiliki izin threads_content_publish. Buat token baru dengan izin ini.',threads_debug_user_missing:'Identitas pengguna tidak tersedia pada metadata token.',threads_account_mismatch:'Token bukan untuk akun @ootd.web.id.',threads_expiry_invalid:'Masa berlaku token tidak valid atau telah habis.',threads_credentials_invalid:'Periksa format token dan Threads App Secret.',threads_app_token_invalid:'Meta tidak mengembalikan token aplikasi. Periksa Threads App Secret.',threads_http_400:'Meta menolak permintaan. Periksa token dan Threads App Secret.',threads_http_401:'Meta menolak autentikasi Threads.',threads_http_403:'Meta menolak izin akses Threads.',threads_network_error:'Koneksi ke Threads API gagal. Coba kembali.'};
function oauthFailureText(code:string){
 const m=/^threads_(code_exchange|long_exchange|app_token|debug_token|profile)_(?:http_[0-9]{3}|network_error)$/.exec(code);
 const stages:Record<string,string>={code_exchange:'Pertukaran kode otorisasi',long_exchange:'Pertukaran token jangka panjang',app_token:'Pembuatan token aplikasi',debug_token:'Validasi metadata token',profile:'Validasi profil Threads'};
 return connectionErrors[code]||(m?stages[m[1]]+' gagal. Koneksi lama dipertahankan.':'Periksa status akun dan mulai ulang jika diperlukan.');
}
const when=(v:string|null|undefined)=>v?new Date(v).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'})+' WIB':'—';
type ConnectionTone='valid'|'warning'|'invalid'|'neutral';
function connectionTone(status:string,error:string):ConnectionTone{
 if(status==='Token tidak valid / kedaluwarsa')return 'invalid';
 if(error||status==='Belum terverifikasi')return 'warning';
 if(status==='Valid saat diperiksa')return 'valid';
 return 'neutral';
}
function connectionStatus(c:MetaConnection|ThreadsConnection|PinterestConnection|undefined,busy:boolean){
 if(!c)return busy?'Memeriksa…':'Belum terverifikasi';
 if(c.state==='disconnected')return 'Belum terhubung';
 if(c.state==='invalid'||(c.expires_at&&Date.parse(c.expires_at)<=Date.now())||('data_expires_at' in c&&c.data_expires_at&&Date.parse(c.data_expires_at)<=Date.now()))return 'Token tidak valid / kedaluwarsa';
 if(c.state==='valid')return 'Valid saat diperiksa';
 return 'Belum terverifikasi';
}
function useConnection<T extends {oauth_config?:OAuthConfig;health?:Health|null}>(provider:Provider){
 const [data,setData]=useState<T|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(''),[manualError,setManualError]=useState('');
 const lock=useRef(false);
 async function run(action:string,body:Record<string,unknown>={},success=''){
  if(lock.current)return false;lock.current=true;setBusy(true);const manualAction=action==='connect'||action==='threads_connect';if(manualAction)setManualError('');else setError('');setNotice('');
  try{const next=await requestSocial<T>(action,body);setData(prev=>({...next,oauth_config:next.oauth_config??prev?.oauth_config}));setError('');setManualError('');setNotice(success);return true;}
  catch(e){const code=e instanceof Error?e.message:'';(manualAction?setManualError:setError)(provider==='threads'?(connectionErrors[code]||'Threads belum dapat diproses. Coba lagi.'):(code||'Meta belum dapat diproses. Coba lagi.'));return false;}
  finally{lock.current=false;setBusy(false);}
 }
 async function beginOAuth(){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{const result=await requestSocial<{authorize_url:string}>('social_oauth_start',{provider});const url=new URL(result.authorize_url);if(provider==='threads'?(url.origin!=='https://threads.net'||url.pathname!=='/oauth/authorize'):provider==='pinterest'?(url.origin!=='https://www.pinterest.com'||url.pathname!=='/oauth/'):(url.origin!=='https://www.facebook.com'||url.pathname!=='/v27.0/dialog/oauth'))throw Error('oauth_input_invalid');location.assign(url.href);}
  catch(e){setError(e instanceof Error?(connectionErrors[e.message]||'Otorisasi '+provider+' belum tersedia.'):'Otorisasi '+provider+' belum tersedia.');lock.current=false;setBusy(false);}
 }
 return {data,setData,busy,notice,error,manualError,clearManualError:()=>setManualError(''),run,beginOAuth,setNotice};
}
function HealthNotice({health,expires,dataExpires}:{health:Health|null|undefined;expires?:string|null;dataExpires?:string|null}){
 const soon=[expires,dataExpires].filter((x):x is string=>!!x).map(x=>Date.parse(x)).some(x=>x<=Date.now()+7*86400000);
 const warning=health?.expired_lease?'Pemeriksaan otomatis belum selesai. Cek kembali.':health?.state==='attention'?'Pemeriksaan terakhir mengalami gangguan; koneksi sebelumnya dipertahankan.':health?.state==='invalid'?'Otorisasi ulang diperlukan.':null;
 // Healthy and invalid checks already update the connection's checked_at; avoid repeating that date.
 return <>{warning&&<small role="status" className="social-connect-pending social-connect-health-warning">{warning}{health?.code?' ('+health.code+')':''}{health?.state==='attention'&&health.checked_at?' · '+when(health.checked_at):''}</small>}{soon&&health?.state!=='invalid'&&<small role="status" className="social-connect-pending social-connect-health-warning">Token atau akses data akan habis dalam 7 hari atau kurang. Periksa koneksi.</small>}</>;
}
type TagReadiness={state:string;missing_scopes:string[];as_of:string;shopee_affiliate_verified:false;publish_verified:false};
const tagReadinessLabels:Record<string,string>={scope_missing:'Izin belum tersedia',not_eligible:'Akun belum memenuhi syarat Instagram Shopping',no_catalog:'Katalog belum tersedia',catalog_readable:'Katalog Shopping terbaca, belum terverifikasi untuk Shopee',permission_denied:'Izin ditolak Meta',rate_limited:'Batas permintaan tercapai',request_rejected:'Permintaan ditolak Meta',unavailable:'Pemeriksaan belum tersedia'};
function InstagramProductTagReadiness({enabled}:{enabled:boolean}){
 const [result,setResult]=useState<TagReadiness|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 async function check(){
  if(lock.current||!enabled)return;
  lock.current=true;setBusy(true);setResult(null);setError('');
  try{setResult(await requestSocial<TagReadiness>('instagram_product_tag_probe'));}
  catch{setError('Pemeriksaan tag produk belum tersedia. Coba kembali.');}
  finally{lock.current=false;setBusy(false);}
 }
 return <div className="social-connect-group" aria-label="Tag produk Instagram">
  <div className="social-connect-group-heading"><h3>Tag produk Reels Instagram</h3><div className="social-connect-actions"><button type="button" className="btn alt" disabled={!enabled||busy} onClick={()=>void check()}><Icon name="refresh"/>{busy?'Memeriksa…':'Cek akses'}</button></div></div>
  <small>Tag produk kemitraan Shopee belum didukung oleh API katalog publik Instagram. Jadwal Reels tetap berjalan tanpa tag.</small>
  {result&&<div role="status"><strong className="social-connect-pending">{tagReadinessLabels[result.state]??'Belum terverifikasi'} · {when(result.as_of)}</strong>{result.missing_scopes.length>0&&<small className="social-connect-pending social-connect-health-warning">Izin katalog: {result.missing_scopes.join(', ')}</small>}</div>}
  {error&&<small role="alert" className="social-connect-pending social-connect-health-warning">{error}</small>}
 </div>;
}
function Account({icon,name,account,status,tone}:{icon:'facebook'|'instagram'|'threads'|'pinterest';name:string;account:string;status:string;tone:ConnectionTone}){
 return <div className="social-connect-account"><span className="social-connect-icon"><Icon name={icon}/></span><div className="social-connect-identity"><strong>{name}</strong><small>{account}</small></div><span className="social-connect-status" data-tone={tone}>{status}</span></div>;
}
function ManualForm({provider,busy,save,cancel}:{provider:Provider;busy:boolean;save:(body:Record<string,unknown>)=>Promise<boolean>;cancel:()=>void}){
 const meta=provider==='meta';
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,v=new FormData(form);if(await save({token:String(v.get('token')||''),appSecret:String(v.get('appSecret')||'')})){form.reset();cancel();}}
 return <form className="product-form social-connect-form" autoComplete="off" onSubmit={submit}><label>{meta?'Access Token Meta':'Threads Access Token'}<input type="password" name="token" required autoComplete="new-password" maxLength={10000} disabled={busy} spellCheck={false} autoCapitalize="none"/></label><label>{meta?'Meta App Secret':'Threads App Secret'}<input type="password" name="appSecret" required autoComplete="new-password" maxLength={32} disabled={busy} spellCheck={false} autoCapitalize="none"/></label><small>Cadangan manual. Kredensial disimpan terenkripsi dan tidak ditampilkan kembali.</small><div className="social-connect-actions"><button className="btn" disabled={busy}>{busy?'Memvalidasi…':meta?'Validasi & simpan':'Validasi & simpan Threads'}</button><button className="btn alt" type="button" disabled={busy} onClick={cancel}>Batal</button></div></form>;
}
function AppConfiguration({provider,config,onSaved}:{provider:Provider;config:OAuthConfig|undefined;onSaved:()=>Promise<boolean>}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[failed,setFailed]=useState(false);
 if(!config)return null;
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(busy||!config)return;const form=e.currentTarget,v=new FormData(form);setBusy(true);setMessage('');setFailed(false);try{await requestSocial('social_oauth_config_save',{provider,revision:config.revision,appSecret:String(v.get('appSecret')||''),loginConfigId:String(v.get('loginConfigId')||'')});form.reset();await onSaved();setMessage('App Secret diverifikasi dan disimpan. Token publikasi tidak diubah.');}catch(e){setFailed(true);setMessage(e instanceof Error?(connectionErrors[e.message]||'Konfigurasi aplikasi belum dapat diverifikasi. Periksa pengaturan aplikasi provider.'):'Konfigurasi gagal.');}finally{setBusy(false);}}
 return <details className="social-connect-app"><summary>Konfigurasi aplikasi</summary><form className="product-form social-connect-form" autoComplete="off" onSubmit={submit}><label>App ID<input readOnly value={config.app_id}/></label><label>Redirect URI<input readOnly value={config.redirect_uri} onFocus={e=>e.currentTarget.select()}/></label>{provider==='meta'&&<label>Login Configuration ID (opsional)<input name="loginConfigId" defaultValue={config.login_config_id??''} pattern="[0-9]{1,100}" maxLength={100} inputMode="numeric" disabled={busy}/></label>}<label>{provider==='pinterest'?'Kunci rahasia aplikasi':'App Secret'}<input name="appSecret" type="password" maxLength={provider==='pinterest'?256:32} autoComplete="new-password" spellCheck={false} disabled={busy} placeholder={config.configured?'Kosongkan untuk memakai secret tersimpan':'Masukkan secret aplikasi'}/></label><small>{config.configured?'App Secret tersimpan · '+when(config.verified_at):'Belum dikonfigurasi. Gunakan secret aplikasi yang sama.'}</small><StudioHelp title="Konfigurasi aplikasi">OAuth tersedia setelah konfigurasi aplikasi siap.</StudioHelp><button className="btn" disabled={busy}>{busy?'Memvalidasi…':'Validasi & simpan aplikasi'}</button>{message&&<p role={failed?'alert':'status'}>{message}</p>}</form></details>;
}
type PinterestBoardSelection=Pick<PinterestConnection,'board_id'|'board_name'|'affiliate_board_id'|'affiliate_board_name'>;
function PinterestBoard({connection,slots,standard,onSaved,onBoardsSaved}:{connection:PinterestConnection;slots:PinterestSlot[];standard:boolean;onSaved:()=>Promise<boolean>;onBoardsSaved:(selection:PinterestBoardSelection)=>void}){
 type Board={id:string;name:string;proof?:{name:string;expires:number;signature:string}};
 type Preview={image_id:string;image_url:string;title:string;board:string;revision:string};
 const [preview,setPreview]=useState<Preview|null>(null),[pinUrl,setPinUrl]=useState(''),[testBusy,setTestBusy]=useState(false),[testError,setTestError]=useState('');
 async function testPin(send=false){
  if(testBusy||send&&!preview)return;
  setTestBusy(true);setTestError('');
  try{
   if(send&&preview){
    const result=await requestSocial<{url:string}>('pinterest_trial_send',{image_id:preview.image_id,revision:preview.revision});
    setPinUrl(result.url);
   }else{
    setPinUrl('');
    setPreview(await requestSocial<Preview>('pinterest_trial_preview'));
   }
  }catch(e){setTestError(e instanceof Error?e.message:'Pin Uji gagal diproses.');}
  finally{setTestBusy(false);}
 }
 const [boards,setBoards]=useState<Board[]>([]),[selected,setSelected]=useState(connection.board_id??''),[affiliate,setAffiliate]=useState(connection.affiliate_board_id??''),[bookmark,setBookmark]=useState<string|null>(null);
 const [busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[message,setMessage]=useState(''),[saveMessage,setSaveMessage]=useState('');
 const [editing,setEditing]=useState(false),[loadingBoards,setLoadingBoards]=useState(false),[boardLoadError,setBoardLoadError]=useState('');
 const boardRequest=useRef(false);
 const loadBoards=useCallback(async(next?:string)=>{
  if(boardRequest.current)return;
  boardRequest.current=true;
  setLoadingBoards(true);
  setBoardLoadError('');
  try{
   const result=await requestSocial<{boards:Board[];bookmark:string|null}>('pinterest_boards',next?{bookmark:next}:{});
   setBoards(previous=>next?[...new Map([...previous,...result.boards].map(board=>[board.id,board])).values()]:result.boards);
   setBookmark(result.bookmark);
   setLoaded(true);
  }catch(e){setBoardLoadError(e instanceof Error?e.message:'Daftar board gagal dimuat.');}
  finally{boardRequest.current=false;setLoadingBoards(false);}
 },[]);
 // Start the read on opening Pinterest settings, before the edit control is used.
 useEffect(()=>{void loadBoards();},[loadBoards]);
 async function setPublishing(enabled:boolean){
  setBusy(true);setMessage('');
  try{
   await requestSocial('pinterest_schedule_save',{enabled});
   await onSaved();
   setMessage(enabled?'Jadwal Pinterest aktif.':'Jadwal Pinterest dijeda.');
  }catch(e){setMessage(e instanceof Error?e.message:'Jadwal Pinterest gagal diperbarui.');}
  finally{setBusy(false);}
 }
 async function save(){
  setBusy(true);setSaveMessage('');
  try{
   const saved=await requestSocial<PinterestBoardSelection>('pinterest_board_save',{board_id:selected,affiliate_board_id:affiliate,board_proof:boards.find(board=>board.id===selected)?.proof,affiliate_board_proof:boards.find(board=>board.id===affiliate)?.proof});
   onBoardsSaved(saved);setEditing(false);setSaveMessage('Board tujuan tersimpan.');
  }catch(e){setSaveMessage(e instanceof Error?e.message:'Board tujuan gagal disimpan.');}
  finally{setBusy(false);}
 }
 return <div className="product-form social-connect-form">
  {!standard&&<button type="button" className="btn" disabled={testBusy} onClick={()=>void testPin()}>Buat Pin Uji</button>}
  {!preview&&testError&&<p role="alert">{testError}</p>}
  {preview&&<StudioModal title="Pratinjau Pin Uji" close={()=>{if(!testBusy)setPreview(null);}}>
   <div className="pinterest-pin-preview"><img src={preview.image_url} alt={preview.title}/><strong>{preview.title}</strong>
    <span>Board Sandbox · {preview.board}</span>
    {testError&&<p role="alert">{testError}</p>}
    {pinUrl?<a className="btn" href={pinUrl} target="_blank" rel="noreferrer">Lihat Pin</a>:<button type="button" className="btn" disabled={testBusy||!!testError} onClick={()=>void testPin(true)}>{testBusy?'Mengirim…':'Kirim Pin Uji'}</button>}
   </div>
  </StudioModal>}
  <section className="pinterest-daily"><div className="social-connect-group-heading"><h3>Jadwal harian</h3><small>WIB</small></div>
  {[{affiliate:false,name:connection.board_name||'Board inspirasi'},{affiliate:true,name:connection.affiliate_board_name||'Board afiliasi'}].map(group=><div className="pinterest-day-row" key={group.name}><strong>{group.name}</strong><div>{slots.filter(slot=>(slot.stage==='BOFU')===group.affiliate).map(slot=><time key={slot.at_time} title={slot.label}>{slot.at_time.slice(0,5).replace(":",".")}</time>)}</div></div>)}
  </section>
  <div className="social-connect-actions"><button type="button" className="btn alt" disabled={busy} aria-expanded={editing} onClick={()=>{setSaveMessage('');setEditing(open=>!open);}}>{editing?'Tutup pilihan board':'Ubah board'}</button>
  {editing&&bookmark&&<button type="button" className="btn alt" disabled={busy||loadingBoards} onClick={()=>void loadBoards(bookmark)}>Muat board lainnya</button>}</div>
  {editing&&loadingBoards&&<small role="status">Memuat board dari Pinterest…</small>}
  {editing&&boardLoadError&&<div><small role="alert">{boardLoadError}</small> <button type="button" className="btn alt" disabled={loadingBoards||busy} onClick={()=>void loadBoards(loaded?bookmark??undefined:undefined)}>Coba lagi</button></div>}
  {editing&&loaded&&boards.length>0&&<><label>Board inspirasi<select value={selected} disabled={busy} onChange={e=>setSelected(e.target.value)}><option value="">Pilih board</option>{boards.map(board=><option key={board.id} value={board.id}>{board.name}</option>)}</select></label>
  <label>Board afiliasi<select value={affiliate} disabled={busy} onChange={e=>setAffiliate(e.target.value)}><option value="">Pilih board</option>{boards.map(board=><option key={board.id} value={board.id}>{board.name}</option>)}</select></label>
  <button type="button" className="btn" disabled={busy||selected===affiliate||!boards.some(board=>board.id===selected)||!boards.some(board=>board.id===affiliate)||(selected===connection.board_id&&affiliate===connection.affiliate_board_id)} onClick={()=>void save()}>{busy?'Menyimpan…':'Simpan board tujuan'}</button></>}
  {editing&&loaded&&!boards.length&&<p>Belum ada board publik pada halaman ini.</p>}
  {saveMessage&&<p className="pinterest-save-feedback" role="status">{saveMessage}</p>}
  <div className="pinterest-day-row"><div><span className="studio-help-label"><strong>Publikasi otomatis</strong>{!standard&&<StudioHelp title="Publikasi otomatis Pinterest">Akses Standard diperlukan untuk menjalankan jadwal publik kedua board.</StudioHelp>}</span></div>{!standard&&!connection.publishing_enabled?<small>Perlu akses Standard</small>:<button type="button" className="pinterest-publish-switch" role="switch" aria-label="Publikasi otomatis kedua board" aria-checked={!!connection.publishing_enabled} disabled={busy||(!connection.publishing_enabled&&(!connection.board_id||!connection.affiliate_board_id))} onClick={()=>void setPublishing(!connection.publishing_enabled)}><span aria-hidden="true"/></button>}</div>
  {message&&<p role="status">{message}</p>}
 </div>;
}
export function SocialIntegrations(){
 const [providerPage,setProviderPage]=useState<'meta'|'threads'|null>(null);
 useEffect(()=>{if(providerPage)window.scrollTo(0,0);},[providerPage]);
 const [pinterestPage,setPinterestPage]=useState(false),[pinterestAdvanced,setPinterestAdvanced]=useState(false);
 useEffect(()=>{if(pinterestPage)window.scrollTo(0,0);},[pinterestPage,pinterestAdvanced]);
 const meta=useConnection<MetaSnapshot>('meta'),threads=useConnection<ThreadsSnapshot>('threads'),pinterest=useConnection<PinterestSnapshot>('pinterest');
 const [manual,setManual]=useState<Provider|null>(null),[disconnect,setDisconnect]=useState<Provider|null>(null);
 const [callbackNotice,setCallbackNotice]=useState(''),[callbackBusy,setCallbackBusy]=useState(false);
 useEffect(()=>{const callback=takeSocialCallback();
 if(!callback){void meta.run('status');void threads.run('threads_status');void pinterest.run('pinterest_status');return;}
 if('cancelled' in callback){void meta.run('status');void threads.run('threads_status');void pinterest.run('pinterest_status');setCallbackNotice('Otorisasi dibatalkan. Koneksi sebelumnya tidak diubah.');return;}
 setCallbackBusy(true);void requestSocial<{provider:Provider;connected:boolean}>('social_oauth_complete',callback).then(r=>setCallbackNotice(r.connected?'Koneksi '+(r.provider==='meta'?'Facebook dan Instagram':r.provider==='threads'?'Threads':'Pinterest')+' berhasil diperbarui.':'Koneksi belum diperbarui.')).catch(e=>{const code=e instanceof Error&&/^(?:oauth_[a-z0-9_]+|threads_[a-z0-9_]+|pinterest_[a-z0-9_]+)$/.test(e.message)&&e.message.length<=80?e.message:'oauth_request_failed';setCallbackNotice('Otorisasi belum berhasil. '+oauthFailureText(code)+' ('+code+')');}).finally(()=>{setCallbackBusy(false);void meta.run('status');void threads.run('threads_status');void pinterest.run('pinterest_status');});
 },[]);
 const mc=meta.data?.connection,tc=threads.data?.connection,ms=connectionStatus(mc,meta.busy),ts=connectionStatus(tc,threads.busy);
 const pc=pinterest.data?.connection,ps=connectionStatus(pc,pinterest.busy);const activeMeta=!!mc&&mc.state!=='disconnected',activeThreads=!!tc&&tc.state!=='disconnected',activePinterest=!!pc&&pc.state!=='disconnected';
 const selected=disconnect==='meta'?meta:disconnect==='threads'?threads:pinterest;
 const disconnectDialog=disconnect&&<StudioModal title={disconnect==='meta'?'Putuskan koneksi Meta?':disconnect==='threads'?'Putuskan koneksi Threads?':'Putuskan koneksi Pinterest?'} close={()=>{if(!selected.busy)setDisconnect(null);}}><p>{disconnect==='meta'?'Hapus kredensial Facebook dan Instagram dari OOTD? Publikasi yang membutuhkan koneksi ini tidak dapat berjalan.':disconnect==='threads'?'Publikasi Threads akan dihentikan.':'Koneksi Pinterest akan diputus.'}</p><div className="social-connect-actions"><button className="btn alt" disabled={selected.busy} onClick={()=>setDisconnect(null)}>Batal</button><button className="btn" disabled={selected.busy} onClick={async()=>{if(await selected.run(disconnect==='meta'?'disconnect':disconnect==='threads'?'threads_disconnect':'pinterest_disconnect',{},'Koneksi diputus.')){setManual(null);setDisconnect(null);}}}>Putuskan</button></div>{selected.error&&<p role="alert">{selected.error}</p>}</StudioModal>;
 if(providerPage)return <section className="social-connect pinterest-page" aria-label="Pengaturan integrasi">
 <header className="pinterest-page-heading"><button type="button" className="btn alt" aria-label="Kembali ke integrasi" onClick={()=>{setManual(null);setProviderPage(null);}}>←</button><h2>{providerPage==='meta'?'Meta':'Threads'}</h2></header>
 <div className="panel social-connect-card">{providerPage==='meta'?<> <section className="social-connect-group" aria-label="Meta Facebook dan Instagram">
 <div className="social-connect-group-heading"><div className="social-connect-actions"><button className="btn alt" disabled={meta.busy} onClick={()=>void meta.run('social_health_check',{provider:'meta'})}><Icon name="refresh"/>Cek status Meta</button>{meta.data?.oauth_config?.ready&&<button className="btn" disabled={meta.busy||callbackBusy} onClick={()=>void meta.beginOAuth()}>{activeMeta?'Hubungkan ulang Meta':'Hubungkan Meta'}</button>}</div></div>
 <Account icon="facebook" name="Facebook" account={mc?.page_name||'OOTD'} status={ms} tone={connectionTone(ms,meta.error)}/>
 <Account icon="instagram" name="Instagram" account={mc?.instagram_username?'@'+mc.instagram_username:'@ootd.web.id'} status={ms} tone={connectionTone(ms,meta.error)}/>
 <dl className="social-connect-meta"><div><dt>Token</dt><dd>{mc?.expires_at?when(mc.expires_at):ms==='Valid saat diperiksa'?'Tanpa tanggal tetap':'—'}</dd></div><div><dt>Akses data</dt><dd>{when(mc?.data_expires_at)}</dd></div><div><dt>Terakhir diperiksa</dt><dd>{when(mc?.checked_at)}</dd></div></dl>
 <StudioNotice message={meta.error||meta.notice} tone={meta.error?'error':'success'}/>
 <HealthNotice health={meta.data?.health} expires={mc?.expires_at} dataExpires={mc?.data_expires_at}/>
 {!meta.data?.oauth_config?.ready&&<small className="social-connect-pending">OAuth Meta belum diaktifkan</small>}
 </section>
 <InstagramProductTagReadiness key={mc?.checked_at??'unknown'} enabled={mc?.state==='valid'&&!meta.busy&&!callbackBusy}/>
</>:<> <section className="social-connect-group" aria-label="Koneksi Threads">
 <div className="social-connect-group-heading"><div className="social-connect-actions"><button className="btn alt" disabled={threads.busy} onClick={()=>void threads.run('social_health_check',{provider:'threads'})}><Icon name="refresh"/>Cek token Threads</button>{threads.data?.oauth_config?.ready&&<button className="btn" disabled={threads.busy} onClick={()=>void threads.beginOAuth()}>{activeThreads?'Hubungkan ulang Threads':'Hubungkan Threads'}</button>}</div></div>
 <Account icon="threads" name="Threads" account={tc?.username?'@'+tc.username:'@ootd.web.id'} status={ts} tone={connectionTone(ts,threads.error)}/>
 <dl className="social-connect-meta"><div><dt>Token hingga</dt><dd>{when(tc?.expires_at)}</dd></div><div><dt>Publikasi otomatis</dt><dd>{tc?tc.enabled?'Aktif':'Nonaktif':'—'}</dd></div><div><dt>Terakhir diperiksa</dt><dd>{when(tc?.checked_at)}</dd></div></dl>
 <StudioNotice message={threads.error||threads.notice} tone={threads.error?'error':'success'}/>
 <HealthNotice health={threads.data?.health} expires={tc?.expires_at}/>
 {!threads.data?.oauth_config?.ready&&<small className="social-connect-pending">OAuth Threads belum diaktifkan</small>}
 </section>
</>}</div>
 <details className="panel social-connect-advanced"><summary><Icon name="settings"/><span><strong>Konfigurasi lanjutan</strong></span></summary>
 <div className="social-connect-advanced-content">{providerPage==='meta'?<> <section><AppConfiguration provider="meta" config={meta.data?.oauth_config} onSaved={()=>meta.run('status')}/><div className="social-connect-actions"><button className="btn alt" disabled={meta.busy} onClick={()=>{meta.clearManualError();threads.clearManualError();setManual(manual==='meta'?null:'meta');}}>Token manual Meta</button>{activeMeta&&<button className="social-connect-disconnect" disabled={meta.busy} onClick={()=>setDisconnect('meta')}>Putuskan koneksi Meta</button>}</div>{manual==='meta'&&<><ManualForm provider="meta" busy={meta.busy} save={body=>meta.run('connect',body,'Token baru tersimpan secara aman.')} cancel={()=>{meta.clearManualError();setManual(null);}}/>{meta.manualError&&<p role="alert" className="automation-notice is-error">{meta.manualError}</p>}</>}</section></>:<> <section><AppConfiguration provider="threads" config={threads.data?.oauth_config} onSaved={()=>threads.run('threads_status')}/><div className="social-connect-actions"><button className="btn alt" disabled={threads.busy} onClick={()=>{meta.clearManualError();threads.clearManualError();setManual(manual==='threads'?null:'threads');}}>Token manual Threads</button>{activeThreads&&<button className="social-connect-disconnect" disabled={threads.busy} onClick={()=>setDisconnect('threads')}>Putuskan koneksi Threads</button>}</div>{manual==='threads'&&<><ManualForm provider="threads" busy={threads.busy} save={body=>threads.run('threads_connect',body,'Token baru tersimpan secara aman.')} cancel={()=>{threads.clearManualError();setManual(null);}}/>{threads.manualError&&<p role="alert" className="automation-notice is-error">{threads.manualError}</p>}</>}</section></>}</div></details>
 {disconnectDialog}
 </section>;
 if(pinterestPage)return <section className="social-connect pinterest-page" aria-label="Pengaturan Pinterest">
 <header className="pinterest-page-heading"><button type="button" className="btn alt" aria-label="Kembali" onClick={()=>{if(pinterestAdvanced)setPinterestAdvanced(false);else setPinterestPage(false);}}>←</button><h2>{pinterestAdvanced?'Pengaturan lanjutan':'Pinterest'}</h2></header>
 {pinterestAdvanced?<div className="panel pinterest-account-panel">
 <AppConfiguration provider="pinterest" config={pinterest.data?.oauth_config} onSaved={()=>pinterest.run('pinterest_status')}/>
 </div>:<>
 <div className="panel pinterest-account-panel">
  <Account icon="pinterest" name="Pinterest" account={pc?.username?'@'+pc.username:'Akun Pinterest'} status={ps==='Valid saat diperiksa'?'Terhubung':ps} tone={connectionTone(ps,pinterest.error)}/>
 <details className="pinterest-account-menu"><summary aria-label="Opsi akun Pinterest">⋯</summary><div className="pinterest-account-actions">
 {pinterest.data?.oauth_config?.ready&&<button className="btn alt" disabled={pinterest.busy||callbackBusy} onClick={()=>void pinterest.beginOAuth()}>{activePinterest?'Hubungkan ulang':'Hubungkan Pinterest'}</button>}
 {activePinterest&&<button type="button" className="social-connect-disconnect" onClick={()=>setDisconnect('pinterest')}>Putuskan koneksi</button>}
 </div></details></div>
 {pinterest.error&&<p role="alert">{pinterest.error}</p>}
 {pc?.state==='valid'&&<PinterestBoard key={pc.username} connection={pc} slots={pinterest.data?.slots??[]} standard={pinterest.data?.standard_ready===true} onSaved={()=>pinterest.run('pinterest_status')} onBoardsSaved={selection=>pinterest.setData(current=>current?{...current,connection:{...current.connection,...selection}}:current)}/>}
 <button type="button" className="btn alt pinterest-advanced-link" onClick={()=>setPinterestAdvanced(true)}>Pengaturan lanjutan <span aria-hidden="true">›</span></button>
 </>}
 {disconnectDialog}
 </section>;
 return <section className="social-connect" aria-label="Integrasi media sosial">
 <header className="social-connect-heading"><h2>Integrasi akun</h2><button className="btn alt social-connect-check-all" disabled={meta.busy||threads.busy||pinterest.busy} onClick={()=>{void meta.run('social_health_check',{provider:'meta'});void threads.run('social_health_check',{provider:'threads'});void pinterest.run('pinterest_status');}}><Icon name="refresh"/>Cek semua</button></header>
 {callbackBusy&&<p role="status">Memvalidasi otorisasi…</p>}{callbackNotice&&<p role="status">{callbackNotice}</p>}
 <div className="panel social-connect-card" aria-label="Koneksi Meta, Threads, dan Pinterest">
 <section className="social-connect-group pinterest-entry" aria-label="Meta Facebook dan Instagram">
 <div> <Account icon="facebook" name="Facebook" account={mc?.page_name||'OOTD'} status={ms} tone={connectionTone(ms,meta.error)}/>
 <Account icon="instagram" name="Instagram" account={mc?.instagram_username?'@'+mc.instagram_username:'@ootd.web.id'} status={ms} tone={connectionTone(ms,meta.error)}/></div>
 <button type="button" className="btn alt" aria-label="Buka pengaturan Meta" onClick={()=>setProviderPage('meta')}>›</button>
 </section>
 <section className="social-connect-group pinterest-entry" aria-label="Koneksi Threads">
 <div> <Account icon="threads" name="Threads" account={tc?.username?'@'+tc.username:'@ootd.web.id'} status={ts} tone={connectionTone(ts,threads.error)}/></div>
 <button type="button" className="btn alt" aria-label="Buka pengaturan Threads" onClick={()=>setProviderPage('threads')}>›</button>
 </section>
 <section className="social-connect-group pinterest-entry" aria-label="Koneksi Pinterest">
  <Account icon="pinterest" name="Pinterest" account={pc?.username?'@'+pc.username:'Akun Pinterest'} status={ps} tone={connectionTone(ps,pinterest.error)}/>
 <button type="button" className="btn alt" aria-label="Buka pengaturan Pinterest" onClick={()=>setPinterestPage(true)}>›</button>
 </section>
 </div>

 {disconnectDialog}
 </section>;
}
