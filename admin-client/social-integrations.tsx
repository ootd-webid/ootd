import {useEffect,useRef,useState,type FormEvent} from 'react';
import {requestSocial} from './studio-data';
import {Icon} from './studio-icons';
import {StudioModal} from './studio-modal';
import {takeSocialCallback} from './social-oauth-callback';
import './social-integrations.css';
type Provider='meta'|'threads';
type MetaConnection={state:string;page_name:string|null;instagram_username:string|null;expires_at:string|null;data_expires_at:string|null;checked_at:string|null};
type ThreadsConnection={state:string;username:string|null;expires_at:string|null;checked_at:string|null;enabled:boolean};
type MetaSnapshot={connection:MetaConnection};
type ThreadsSnapshot={connection:ThreadsConnection;oauth_ready?:boolean};
const connectionErrors:Record<string,string>={oauth_not_ready:'OAuth belum diaktifkan. Gunakan koneksi yang sudah tersimpan.',oauth_start_rejected:'Terlalu banyak percobaan atau sesi berubah. Coba lagi nanti.',oauth_state_expired_or_used:'Otorisasi kedaluwarsa atau sudah digunakan. Hubungkan ulang dari Studio.',oauth_app_not_configured:'Konfigurasi App Secret diperlukan terlebih dahulu.',oauth_session_invalid:'Sesi berubah. Masuk kembali dan mulai otorisasi baru.',oauth_account_invalid:'Identitas akun Threads tidak valid.',oauth_token_invalid:'Meta tidak mengembalikan token yang valid.',oauth_input_invalid:'Respons otorisasi tidak valid.',threads_connection_changed:'Koneksi sudah berubah. Mulai otorisasi baru.',threads_debug_missing:'Meta tidak mengembalikan metadata token. Buat token baru melalui Generator Token Pengguna.',threads_token_invalid:'Token Threads ditolak atau sudah tidak valid.',threads_app_mismatch:'Token bukan milik aplikasi OOTD Studio.',threads_basic_missing:'Token belum memiliki izin threads_basic.',threads_publish_scope_missing:'Token belum memiliki izin threads_content_publish. Buat token baru dengan izin ini.',threads_debug_user_missing:'Identitas pengguna tidak tersedia pada metadata token.',threads_account_mismatch:'Token bukan untuk akun @ootd.web.id.',threads_expiry_invalid:'Masa berlaku token tidak valid atau telah habis.',threads_credentials_invalid:'Periksa format token dan Threads App Secret.',threads_app_token_invalid:'Meta tidak mengembalikan token aplikasi. Periksa Threads App Secret.',threads_http_400:'Meta menolak permintaan. Periksa token dan Threads App Secret.',threads_http_401:'Meta menolak autentikasi Threads.',threads_http_403:'Meta menolak izin akses Threads.',threads_network_error:'Koneksi ke Threads API gagal. Coba kembali.'};
const when=(v:string|null|undefined)=>v?new Date(v).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'})+' WIB':'—';
type ConnectionTone='valid'|'warning'|'invalid'|'neutral';
function connectionTone(status:string,error:string):ConnectionTone{
 if(status==='Token tidak valid / kedaluwarsa')return 'invalid';
 if(error||status==='Belum terverifikasi')return 'warning';
 if(status==='Valid saat diperiksa')return 'valid';
 return 'neutral';
}
function connectionStatus(c:MetaConnection|ThreadsConnection|undefined,busy:boolean){
 if(!c)return busy?'Memeriksa…':'Belum terverifikasi';
 if(c.state==='disconnected')return 'Belum terhubung';
 if(c.state==='invalid'||(c.expires_at&&Date.parse(c.expires_at)<=Date.now())||('data_expires_at' in c&&c.data_expires_at&&Date.parse(c.data_expires_at)<=Date.now()))return 'Token tidak valid / kedaluwarsa';
 if(c.state==='valid')return 'Valid saat diperiksa';
 return 'Belum terverifikasi';
}
function useConnection<T>(provider:Provider){
 const [data,setData]=useState<T|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(''),[manualError,setManualError]=useState('');
 const lock=useRef(false);
 async function run(action:string,body:Record<string,unknown>={},success=''){
  if(lock.current)return false;lock.current=true;setBusy(true);const manualAction=action==='connect'||action==='threads_connect';if(manualAction)setManualError('');else setError('');setNotice('');
  try{setData(await requestSocial<T>(action,body));setError('');setManualError('');setNotice(success);return true;}
  catch(e){const code=e instanceof Error?e.message:'';(manualAction?setManualError:setError)(provider==='threads'?(connectionErrors[code]||'Threads belum dapat diproses. Coba lagi.'):(code||'Meta belum dapat diproses. Coba lagi.'));return false;}
  finally{lock.current=false;setBusy(false);}
 }
 async function beginOAuth(){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{const result=await requestSocial<{authorize_url:string}>('threads_oauth_start');const url=new URL(result.authorize_url);if(url.origin!=='https://threads.net'||url.pathname!=='/oauth/authorize')throw Error('oauth_input_invalid');location.assign(url.href);}
  catch(e){setError(e instanceof Error?(connectionErrors[e.message]||'Otorisasi Threads belum tersedia.'):'Otorisasi Threads belum tersedia.');lock.current=false;setBusy(false);}
 }
 return {data,busy,notice,error,manualError,clearManualError:()=>setManualError(''),run,beginOAuth,setNotice};
}
function Account({icon,name,account,status,tone}:{icon:'facebook'|'instagram'|'threads';name:string;account:string;status:string;tone:ConnectionTone}){
 return <div className="social-connect-account"><span className="social-connect-icon"><Icon name={icon}/></span><div className="social-connect-identity"><strong>{name}</strong><small>{account}</small></div><span className="social-connect-status" data-tone={tone}>{status}</span></div>;
}
function ManualForm({provider,busy,save,cancel}:{provider:Provider;busy:boolean;save:(body:Record<string,unknown>)=>Promise<boolean>;cancel:()=>void}){
 const meta=provider==='meta';
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,v=new FormData(form);if(await save({token:String(v.get('token')||''),appSecret:String(v.get('appSecret')||'')})){form.reset();cancel();}}
 return <form className="product-form social-connect-form" autoComplete="off" onSubmit={submit}><label>{meta?'Access Token Meta':'Threads Access Token'}<input type="password" name="token" required autoComplete="new-password" maxLength={10000} disabled={busy} spellCheck={false} autoCapitalize="none"/></label><label>{meta?'Meta App Secret':'Threads App Secret'}<input type="password" name="appSecret" required autoComplete="new-password" maxLength={32} disabled={busy} spellCheck={false} autoCapitalize="none"/></label><small>Cadangan manual. Kredensial disimpan terenkripsi dan tidak ditampilkan kembali.</small><div className="social-connect-actions"><button className="btn" disabled={busy}>{busy?'Memvalidasi…':meta?'Validasi & simpan':'Validasi & simpan Threads'}</button><button className="btn alt" type="button" disabled={busy} onClick={cancel}>Batal</button></div></form>;
}
export function SocialIntegrations(){
 const meta=useConnection<MetaSnapshot>('meta'),threads=useConnection<ThreadsSnapshot>('threads');
 const [manual,setManual]=useState<Provider|null>(null),[disconnect,setDisconnect]=useState<Provider|null>(null);
 useEffect(()=>{void meta.run('status');const callback=takeSocialCallback();
 if(!callback){void threads.run('threads_status');return;}
 if('cancelled' in callback){void threads.run('threads_status').then(()=>threads.setNotice('Otorisasi dibatalkan atau tidak valid. Koneksi sebelumnya tidak diubah.'));return;}
 void threads.run('threads_oauth_complete',callback,'Koneksi Threads berhasil diperbarui.').then(ok=>{if(!ok)void threads.run('threads_status').then(()=>threads.setNotice('Otorisasi belum berhasil. Koneksi sebelumnya tidak diubah. Hubungkan ulang jika diperlukan.'));});
 },[]);
 const mc=meta.data?.connection,tc=threads.data?.connection,ms=connectionStatus(mc,meta.busy),ts=connectionStatus(tc,threads.busy);
 const activeMeta=!!mc&&mc.state!=='disconnected',activeThreads=!!tc&&tc.state!=='disconnected';
 const selected=disconnect==='meta'?meta:threads;
 return <section className="social-connect" aria-label="Integrasi media sosial">
 <header className="social-connect-heading"><h2>Integrasi akun</h2><button className="btn alt social-connect-check-all" disabled={meta.busy||threads.busy} onClick={()=>{void meta.run(activeMeta?'check':'status');void threads.run(activeThreads?'threads_check':'threads_status');}}><Icon name="refresh"/>Cek semua</button></header>
 <div className="panel social-connect-card" aria-label="Koneksi Meta dan Threads">
 <section className="social-connect-group" aria-label="Meta Facebook dan Instagram">
 <div className="social-connect-group-heading"><h3>Meta</h3><div className="social-connect-actions"><button className="btn alt" disabled={meta.busy} onClick={()=>void meta.run(activeMeta?'check':'status')}><Icon name="refresh"/>Cek status Meta</button></div></div>
 <Account icon="facebook" name="Facebook" account={mc?.page_name||'OOTD'} status={ms} tone={connectionTone(ms,meta.error)}/>
 <Account icon="instagram" name="Instagram" account={mc?.instagram_username?'@'+mc.instagram_username:'@ootd.web.id'} status={ms} tone={connectionTone(ms,meta.error)}/>
 <dl className="social-connect-meta"><div><dt>Token</dt><dd>{mc?.expires_at?when(mc.expires_at):ms==='Valid saat diperiksa'?'Tanpa tanggal tetap':'—'}</dd></div><div><dt>Akses data</dt><dd>{when(mc?.data_expires_at)}</dd></div><div><dt>Terakhir diperiksa</dt><dd>{when(mc?.checked_at)}</dd></div></dl>
 {meta.error&&<p className="automation-notice is-error" role="alert">{meta.error}</p>}{meta.notice&&<p className="automation-notice" role="status">{meta.notice}</p>}
 <small className="social-connect-pending">OAuth Meta belum tersedia</small>
 </section>
 <section className="social-connect-group" aria-label="Koneksi Threads">
 <div className="social-connect-group-heading"><h3>Threads</h3><div className="social-connect-actions"><button className="btn alt" disabled={threads.busy} onClick={()=>void threads.run(activeThreads?'threads_check':'threads_status')}><Icon name="refresh"/>Cek token Threads</button>{threads.data?.oauth_ready&&<button className="btn" disabled={threads.busy} onClick={()=>void threads.beginOAuth()}>{activeThreads?'Hubungkan ulang Threads':'Hubungkan Threads'}</button>}</div></div>
 <Account icon="threads" name="Threads" account={tc?.username?'@'+tc.username:'@ootd.web.id'} status={ts} tone={connectionTone(ts,threads.error)}/>
 <dl className="social-connect-meta"><div><dt>Token hingga</dt><dd>{when(tc?.expires_at)}</dd></div><div><dt>Publikasi otomatis</dt><dd>{tc?tc.enabled?'Aktif':'Nonaktif':'—'}</dd></div><div><dt>Terakhir diperiksa</dt><dd>{when(tc?.checked_at)}</dd></div></dl>
 {threads.error&&<p className="automation-notice is-error" role="alert">{threads.error}</p>}{threads.notice&&<p className="automation-notice" role="status">{threads.notice}</p>}
 {!threads.data?.oauth_ready&&<small className="social-connect-pending">OAuth Threads belum diaktifkan</small>}
 </section>
 </div>
 <details className="panel social-connect-advanced"><summary><Icon name="settings"/><span><strong>Konfigurasi lanjutan</strong><small>Token manual dan App Secret</small></span></summary>
 <div className="social-connect-advanced-content">
 <section><h3>Facebook &amp; Instagram</h3><div className="social-connect-actions"><button className="btn alt" disabled={meta.busy} onClick={()=>{meta.clearManualError();threads.clearManualError();setManual(manual==='meta'?null:'meta');}}>Token manual Meta</button>{activeMeta&&<button className="social-connect-disconnect" disabled={meta.busy} onClick={()=>setDisconnect('meta')}>Putuskan koneksi Meta</button>}</div>{manual==='meta'&&<><ManualForm provider="meta" busy={meta.busy} save={body=>meta.run('connect',body,'Token baru tersimpan secara aman.')} cancel={()=>{meta.clearManualError();setManual(null);}}/>{meta.manualError&&<p role="alert" className="automation-notice is-error">{meta.manualError}</p>}</>}</section>
 <section><h3>Threads</h3><div className="social-connect-actions"><button className="btn alt" disabled={threads.busy} onClick={()=>{meta.clearManualError();threads.clearManualError();setManual(manual==='threads'?null:'threads');}}>Token manual Threads</button>{activeThreads&&<button className="social-connect-disconnect" disabled={threads.busy} onClick={()=>setDisconnect('threads')}>Putuskan koneksi Threads</button>}</div>{manual==='threads'&&<><ManualForm provider="threads" busy={threads.busy} save={body=>threads.run('threads_connect',body,'Token baru tersimpan secara aman.')} cancel={()=>{threads.clearManualError();setManual(null);}}/>{threads.manualError&&<p role="alert" className="automation-notice is-error">{threads.manualError}</p>}</>}</section>
 </div></details>
 {disconnect&&<StudioModal title={disconnect==='meta'?'Putuskan koneksi Meta?':'Putuskan koneksi Threads?'} close={()=>{if(!selected.busy)setDisconnect(null);}}><p>{disconnect==='meta'?'Hapus kredensial Facebook dan Instagram dari OOTD? Publikasi yang membutuhkan koneksi ini tidak dapat berjalan.':'Publikasi Threads akan dihentikan.'}</p><div className="social-connect-actions"><button className="btn alt" disabled={selected.busy} onClick={()=>setDisconnect(null)}>Batal</button><button className="btn" disabled={selected.busy} onClick={async()=>{if(await selected.run(disconnect==='meta'?'disconnect':'threads_disconnect',{},'Koneksi diputus.')){setManual(null);setDisconnect(null);}}}>Putuskan</button></div>{selected.error&&<p role="alert">{selected.error}</p>}</StudioModal>}
 </section>;
}
