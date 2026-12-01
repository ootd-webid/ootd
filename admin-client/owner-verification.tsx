import {useEffect,useState,type ReactNode} from 'react';
import {requireAdmin,owner} from './auth';
type Gate='loading'|'verify'|'enroll'|'ready'|'denied'|'error';
export function OwnerVerification({children}:{children:ReactNode}){
 const [gate,setGate]=useState<Gate>('loading'),[factor,setFactor]=useState(''),[qr,setQr]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function inspect(){
  const client=await requireAdmin();const u=await client.auth.getUser();
  if(u.error)throw Error('Identitas belum dapat diperiksa.');
  if(u.data.user?.email?.toLowerCase()!==owner){setGate('denied');return;}
  const a=await client.auth.mfa.getAuthenticatorAssuranceLevel();if(a.error)throw Error('Status authenticator gagal diperiksa.');
  if(a.data.currentLevel==='aal2'){
   const access=await client.rpc('ootd_team_owner');if(access.error)throw Error('Hak akses Owner gagal diperiksa.');
   setGate(access.data===true?'ready':'denied');return;
  }
  const factors=await client.auth.mfa.listFactors();if(factors.error)throw Error('Authenticator gagal dimuat.');
  const id=factors.data.totp.find(x=>x.status==='verified')?.id;
  setFactor(id||'');setGate(id?'verify':'enroll');
 }
 async function reload(){setGate('loading');setMessage('');try{await inspect();}catch(e){setGate('error');setMessage(e instanceof Error?e.message:'Verifikasi gagal.');}}
 useEffect(()=>{void reload();},[]);
 async function enroll(){if(busy)return;setBusy(true);setMessage('');try{const client=await requireAdmin();const r=await client.auth.mfa.enroll({factorType:'totp',issuer:'OOTD'});if(r.error)throw Error('Authenticator gagal didaftarkan.');setFactor(r.data.id);setQr(r.data.totp.qr_code);setGate('verify');}catch(e){setMessage(e instanceof Error?e.message:'Pendaftaran gagal.');}finally{setBusy(false);}}
 async function verify(code:string){if(busy||!factor)return;setBusy(true);setMessage('');try{const client=await requireAdmin();const r=await client.auth.mfa.challengeAndVerify({factorId:factor,code});if(r.error)throw Error('Kode authenticator tidak valid atau kedaluwarsa.');setQr('');await inspect();}catch(e){setMessage(e instanceof Error?e.message:'Verifikasi gagal.');}finally{setBusy(false);}}
 if(gate==='ready')return <>{children}</>;
 return <section className="panel owner-verification" aria-busy={busy||gate==='loading'}>
 {gate==='loading'?<p role="status">Memeriksa akses Owner…</p>:gate==='denied'?<><h2>Akses dibatasi</h2><p>Halaman ini hanya untuk akun Owner yang sah.</p></>:gate==='error'?<><p role="alert">{message}</p><button className="btn alt" onClick={()=>void reload()}>Coba lagi</button></>:<>
 <h2>Verifikasi keamanan</h2><p>Akun Owner dikenali. Konfirmasi authenticator untuk membuka pengaturan sensitif pada perangkat ini.</p>
 {gate==='enroll'?<button className="btn" disabled={busy} onClick={()=>void enroll()}>Hubungkan authenticator</button>:<form onSubmit={e=>{e.preventDefault();const code=String(new FormData(e.currentTarget).get('code')||'');e.currentTarget.reset();if(/^\d{6}$/.test(code))void verify(code);}}>
 {qr&&<><p>Pindai QR melalui aplikasi authenticator.</p><img src={qr} width="180" height="180" alt="QR authenticator"/></>}
 <label htmlFor="owner-code">Kode authenticator</label><input id="owner-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={busy}/><button className="btn" disabled={busy}>{busy?'Memverifikasi…':'Verifikasi'}</button></form>}
 {message&&<p role="alert" className="automation-notice is-error">{message}</p>}
 </>}
 </section>;
}
